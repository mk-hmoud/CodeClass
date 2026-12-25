#include "JudgeEngine.h"
#include "Logger.h"
#include "RedisHandler.h"

#include <chrono>
#include <ctime>
#include <string>
#include <thread>

JudgeEngine::JudgeEngine(const std::string &redisHost, int redisPort, size_t numThreads)
    : judgeWorker_(),
      threadPool_(numThreads),
      freeWorkers_(numThreads)
{
    RedisHandler::initialize(redisHost.c_str(), redisPort);
    LOG_INFO("JudgeEngine initialized with " << numThreads << " threads.");
}

void JudgeEngine::start()
{
    const std::string QUEUE_PENDING = "judge:queue";
    const std::string QUEUE_PROCESSING = "judge:processing_queue";

    // Anything still in the processing queue was taken by a judge that died
    // (crash, OOM, redeploy) before finishing it. Assumes a single judge
    // instance: with two, one would steal the other's in-flight jobs here.
    // Stop old containers first, then put those jobs back at the front of the
    // pending queue so they run next.
    JudgeWorker::killLeftoverContainers();
    std::string recovered;
    size_t recoveredCount = 0;
    while (REDIS()->lmoveRightRight(QUEUE_PROCESSING, QUEUE_PENDING, recovered))
    {
        ++recoveredCount;
        LOG_WARNING("Re-queued job " << recovered << " left unfinished by a previous judge run");
    }
    if (recoveredCount > 0)
        LOG_INFO("Recovered " << recoveredCount << " unfinished job(s)");

    // Liveness for the server's /api/health: a key that lives 30s, refreshed
    // every 10s. If the judge dies or wedges, it expires and health reports it.
    std::thread([]
                {
        while (true)
        {
            REDIS()->set("judge:heartbeat", std::to_string(std::time(nullptr)));
            REDIS()->expire("judge:heartbeat", 30);
            std::this_thread::sleep_for(std::chrono::seconds(10));
        } })
        .detach();

    LOG_INFO("JudgeEngine starting main loop and listening for jobs.");

    while (true)
    {
        {
            std::unique_lock<std::mutex> lock(freeMutex_);
            freeCv_.wait(lock, [this]
                         { return freeWorkers_ > 0; });
        }

        std::string jobId;

        if (!REDIS()->brpoplpush(QUEUE_PENDING, QUEUE_PROCESSING, 0, jobId))
        {
            std::this_thread::sleep_for(std::chrono::seconds(1));
            continue;
        }

        std::string submissionData;
        if (!REDIS()->hget("judge:" + jobId, "data", submissionData))
        {
            LOG_ERROR("Job " << jobId << " exists in queue but data missing in Hash!");
            REDIS()->lrem(QUEUE_PROCESSING, 1, jobId);
            continue;
        }

        LOG_INFO("Job " << jobId << " moved to processing queue.");

        {
            // Only this thread takes workers, so the one seen free above still is.
            std::lock_guard<std::mutex> lock(freeMutex_);
            --freeWorkers_;
        }
        threadPool_.enqueue([this, jobId, submissionData, QUEUE_PROCESSING]
                            {
            try
            {
                this->judgeWorker_.processSubmission(jobId, submissionData);
            }
            catch (...)
            {
                LOG_ERROR("Unexpected exception escaped processSubmission for job " << jobId);
            }

            // Always leave the processing queue, even on failure, or the job
            // would be re-run on every judge restart.
            REDIS()->lrem(QUEUE_PROCESSING, 1, jobId);
            // The job hash was never cleaned up and piled up in Redis forever.
            // Keep it as long as the verdict (the server checks run-job
            // ownership against it), then let Redis drop it.
            REDIS()->expire("judge:" + jobId, 3600);

            LOG_INFO("Job " << jobId << " completed and removed from processing queue.");

            {
                std::lock_guard<std::mutex> lock(freeMutex_);
                ++freeWorkers_;
            }
            freeCv_.notify_one(); });
    }
}
