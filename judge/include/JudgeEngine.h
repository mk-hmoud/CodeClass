#pragma once

#include "RedisHandler.h"
#include "JudgeWorker.h"
#include <condition_variable>
#include <mutex>
#include <string>
#include "ThreadPool.h"

/**
 * @class JudgeEngine
 * @brief Orchestrator for the judge.
 */
class JudgeEngine
{
public:
    JudgeEngine(const std::string &redisHost, int redisPort, size_t numThreads);
    void start();

private:
    JudgeWorker judgeWorker_;
    ThreadPool threadPool_;

    // Workers with nothing to do. A job leaves Redis only when one is free, so
    // the waiting jobs stay in the queue the server measures.
    std::mutex freeMutex_;
    std::condition_variable freeCv_;
    size_t freeWorkers_;
};