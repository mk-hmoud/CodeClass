#include <nlohmann/json.hpp>
#include <iostream>
#include <fstream>
#include <sstream>
#include <sys/wait.h>
#include <fcntl.h>
#include <poll.h>
#include <algorithm>
#include <atomic>
#include <cctype>
#include <csignal>
#include <cstdio>
#include <thread>
#include <chrono>
#include <vector>

#include "JudgeWorker.h"
#include "Logger.h"
#include "RedisHandler.h"
#include "ScopedTempFile.h"

using json = nlohmann::json;

JudgeWorker::JudgeWorker() {}

namespace
{
    // Hard cap on one sandbox container's whole run (build + every test). The
    // runners enforce per-test timeouts themselves; this only catches a runner
    // that hangs or a job that would otherwise hold a worker thread forever.
    // Generous by default: a systems problem may build for 20s and then run
    // each test for up to 10s.
    int containerTimeoutSeconds()
    {
        const char *v = std::getenv("JUDGE_CONTAINER_TIMEOUT_SECONDS");
        int n = v ? std::atoi(v) : 0;
        return n > 0 ? n : 300;
    }

    // Practice runs get less: they are unlimited, so they must not be able to
    // hold workers for minutes while graded submissions wait.
    int runModeTimeoutSeconds()
    {
        return std::min(containerTimeoutSeconds(), 90);
    }

    // Most a sandbox may write. Real results are kilobytes, or a few MB with
    // image output; without a cap a program could fill the disk and memory.
    constexpr size_t MAX_OUTPUT_BYTES = 32 * 1024 * 1024;

    const char *const CONTAINER_LABEL = "codeclass.judge=1";

    // Optional OCI runtime for the sandboxes, e.g. "runsc" for gVisor, which
    // gives each run its own user-space kernel so an escape does not reach
    // the host's. Must be registered with the Docker daemon. Unset = runc.
    const std::string &sandboxRuntime()
    {
        static const std::string runtime = []
        {
            const char *v = std::getenv("JUDGE_SANDBOX_RUNTIME");
            std::string r = v ? v : "";
            for (char c : r)
                if (!std::isalnum(static_cast<unsigned char>(c)) && c != '-' && c != '_' && c != '.')
                {
                    LOG_ERROR("Ignoring invalid JUDGE_SANDBOX_RUNTIME '" << r << "'");
                    return std::string();
                }
            if (!r.empty())
                LOG_INFO("Sandbox containers will use the '" << r << "' runtime");
            return r;
        }();
        return runtime;
    }

    std::atomic<unsigned long> containerSeq{0};

    // Docker names allow [a-zA-Z0-9_.-]; job ids are nanoids or numbers, but be strict.
    std::string containerNameFor(const std::string &jobId)
    {
        std::string safe;
        for (char c : jobId)
            safe += (std::isalnum(static_cast<unsigned char>(c)) || c == '_' || c == '-') ? c : '_';
        return "judge-" + safe + "-" + std::to_string(::getpid()) + "-" + std::to_string(++containerSeq);
    }

    json systemError(const std::string &errorType, const std::string &message)
    {
        return json{{"status", "system_error"},
                    {"error", {{"errorType", errorType}, {"errorMessage", message}, {"fullError", message}}}};
    }

    // Every job ends with a verdict, error or not: the server and the student's
    // editor wait on this key, and without it they wait forever. When the mode
    // could not be read, write both keys -- only the one being polled matters.
    void writeVerdict(const std::string &jobId, const std::string &mode, const json &verdict)
    {
        const std::string body = verdict.dump();
        std::vector<std::string> prefixes;
        if (mode == "submit")
            prefixes = {"judge:submit:verdict:"};
        else if (mode == "run")
            prefixes = {"judge:run:verdict:"};
        else
            prefixes = {"judge:submit:verdict:", "judge:run:verdict:"};
        for (const auto &prefix : prefixes)
        {
            REDIS()->set(prefix + jobId, body);
            REDIS()->expire(prefix + jobId, 3600);
        }
    }

    // fork+exec a short docker CLI command (no shell) and wait for it.
    void runDockerCommand(const std::vector<std::string> &args)
    {
        std::vector<char *> argv;
        for (const auto &a : args)
            argv.push_back(const_cast<char *>(a.c_str()));
        argv.push_back(nullptr);
        pid_t pid = fork();
        if (pid == 0)
        {
            int devnull = open("/dev/null", O_WRONLY);
            if (devnull >= 0)
            {
                dup2(devnull, STDOUT_FILENO);
                dup2(devnull, STDERR_FILENO);
            }
            execvp("docker", argv.data());
            _exit(127);
        }
        if (pid > 0)
        {
            int status = 0;
            waitpid(pid, &status, 0);
        }
    }

    struct ContainerRun
    {
        bool started = false;
        bool timedOut = false;
        bool outputTooLarge = false;
        int exitCode = -1;
        std::string output;
    };

    // Runs one sandbox container with the job on stdin and returns its stdout.
    ContainerRun runContainer(const std::string &image, const std::string &name, const std::string &input, int timeoutSeconds)
    {
        ContainerRun run;
        ScopedTempFile inputFile("/tmp/judge_input_XXXXXX");
        inputFile.write(input);

        std::vector<std::string> args = {
            "docker", "run",
            "--rm",
            "-i",
            "--name", name,
            "--label", CONTAINER_LABEL,
            "--read-only",
            "--network", "none",
            "--cap-drop", "ALL",
            // Root only so that the runner can start student code as another user
            // and stop it; no other power comes with it.
            "--user", "0:0",
            "--cap-add", "SETUID",
            "--cap-add", "SETGID",
            "--cap-add", "KILL",
            "--security-opt", "no-new-privileges",
            "--pids-limit", "64",
            "--memory=256m",
            "--memory-swap", "256m",
            "--cpus=0.5",
            "--tmpfs", "/tmp:exec,size=128m"};
        if (!sandboxRuntime().empty())
            args.push_back("--runtime=" + sandboxRuntime());
        args.push_back(image);
        // Built before fork: the child of a multi-threaded process should only
        // make async-signal-safe calls, so no allocation after fork().
        std::vector<char *> argv;
        for (const auto &a : args)
            argv.push_back(const_cast<char *>(a.c_str()));
        argv.push_back(nullptr);
        const std::string inPath = inputFile.getPath();

        // Close-on-exec: other workers fork at the same time, and a copy of the
        // write end in one of their children would keep this pipe open.
        int outPipe[2];
        if (pipe2(outPipe, O_CLOEXEC) != 0)
        {
            LOG_ERROR("pipe2() failed: " << strerror(errno));
            return run;
        }

        pid_t pid = fork();
        if (pid < 0)
        {
            LOG_ERROR("fork() failed: " << strerror(errno));
            close(outPipe[0]);
            close(outPipe[1]);
            return run;
        }
        if (pid == 0)
        {
            int inFd = open(inPath.c_str(), O_RDONLY);
            if (inFd < 0 || dup2(inFd, STDIN_FILENO) < 0 || dup2(outPipe[1], STDOUT_FILENO) < 0)
                _exit(126);
            close(inFd);
            execvp("docker", argv.data());
            _exit(127);
        }
        run.started = true;

        close(outPipe[1]);

        // Read until the CLI closes its output, the time is up, or it has
        // written more than any real result.
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(timeoutSeconds);
        std::vector<char> buf(64 * 1024);
        while (true)
        {
            const auto left = std::chrono::duration_cast<std::chrono::milliseconds>(
                                  deadline - std::chrono::steady_clock::now())
                                  .count();
            if (left <= 0)
            {
                run.timedOut = true;
                break;
            }
            pollfd pfd{outPipe[0], POLLIN, 0};
            const int ready = poll(&pfd, 1, static_cast<int>(std::min<long long>(left, 1000)));
            if (ready < 0 && errno != EINTR)
            {
                LOG_ERROR("poll() failed: " << strerror(errno));
                break;
            }
            if (ready <= 0)
                continue;
            const ssize_t n = read(outPipe[0], buf.data(), buf.size());
            if (n < 0 && errno == EINTR)
                continue;
            if (n <= 0)
                break;
            if (run.output.size() + static_cast<size_t>(n) > MAX_OUTPUT_BYTES)
            {
                run.outputTooLarge = true;
                break;
            }
            run.output.append(buf.data(), static_cast<size_t>(n));
        }
        close(outPipe[0]);

        int status = 0;
        if (run.timedOut || run.outputTooLarge)
        {
            // Killing only the docker CLI would leave the container running,
            // so kill it by name, then reap the CLI.
            LOG_WARNING("Container " << name << (run.timedOut ? " ran too long" : " wrote too much output") << ", killing it");
            run.output.clear();
            runDockerCommand({"docker", "kill", name});
            kill(pid, SIGKILL);
        }
        while (waitpid(pid, &status, 0) < 0 && errno == EINTR)
        {
        }
        run.exitCode = WIFEXITED(status) ? WEXITSTATUS(status) : -1;
        return run;
    }
}

void JudgeWorker::killLeftoverContainers()
{
    // A judge that crashed or was restarted can leave sandbox containers behind
    // (the docker daemon keeps them running without the CLI). Their jobs are
    // about to be re-queued, so stop the old copies first.
    LOG_INFO("Killing any sandbox containers left over from a previous run");
    std::string cmd = std::string("docker ps -q --filter label=") + CONTAINER_LABEL;
    FILE *pipe = popen(cmd.c_str(), "r");
    if (!pipe)
        return;
    char buf[128];
    std::vector<std::string> ids;
    while (fgets(buf, sizeof(buf), pipe))
    {
        std::string id(buf);
        while (!id.empty() && (id.back() == '\n' || id.back() == '\r'))
            id.pop_back();
        if (!id.empty())
            ids.push_back(id);
    }
    pclose(pipe);
    for (const auto &id : ids)
        runDockerCommand({"docker", "kill", id});
    if (!ids.empty())
        LOG_INFO("Killed " << ids.size() << " leftover container(s)");
}

void JudgeWorker::processSubmission(const std::string &jobId,
                                    const std::string &jsonSubmissionData)
{
    LOG_INFO("Processing job " << jobId);

    // Read the mode first, on its own, so even a job whose payload is
    // otherwise malformed still gets an error verdict on the right key.
    std::string mode;
    try
    {
        mode = json::parse(jsonSubmissionData).value("mode", std::string(""));
    }
    catch (const std::exception &)
    {
    }

    try
    {
        Submission submission = parseSubmission(jsonSubmissionData);

        json inputJson;
        inputJson["language"] = submission.language;
        inputJson["code"] = submission.code;
        inputJson["libraryCode"] = submission.libraryCode;
        inputJson["outputType"] = submission.outputType;
        inputJson["testCases"] = json::array();
        for (const auto &tc : submission.testCases)
        {
            json tcJson;
            tcJson["testCaseId"] = tc.test_case_id;
            tcJson["input"] = tc.input;
            tcJson["expectedOutput"] = tc.expected_output;
            tcJson["isPublic"] = tc.is_public;
            inputJson["testCases"].push_back(tcJson);
        }
        // Systems jobs forward the server-assembled payload verbatim; everything
        // else uses the field-by-field reconstruction above.
        std::string inputStr = submission.runtime == "systems" && !submission.runnerInput.empty()
                                   ? submission.runnerInput
                                   : inputJson.dump();

        const char *image = nullptr;
        if (submission.runtime == "systems")
            image = "judge-systems:latest";
        else if (submission.language == "python")
            image = "judge-py:latest";
        else if (submission.language == "javascript" || submission.language == "typescript")
            image = "judge-js:latest";
        else if (submission.language == "c" || submission.language == "cpp")
            image = "judge-cpp:latest";
        else if (submission.language == "sql")
            image = "judge-sql:latest";
        if (image == nullptr)
        {
            LOG_ERROR("Job " << jobId << " has an unknown language: " << submission.language);
            writeVerdict(jobId, mode, systemError("JUDGE_ERROR", "This language cannot be judged."));
            return;
        }

        LOG_DEBUG("Job " << jobId << " -> " << image << " (" << inputStr.size() << " bytes of input)");
        const int timeoutSeconds = mode == "run" ? runModeTimeoutSeconds() : containerTimeoutSeconds();
        ContainerRun run = runContainer(image, containerNameFor(jobId), inputStr, timeoutSeconds);

        if (!run.started)
        {
            writeVerdict(jobId, mode, systemError("JUDGE_ERROR", "The judge could not start a sandbox. Please try again."));
            return;
        }
        if (run.timedOut)
        {
            writeVerdict(jobId, mode, systemError("JUDGE_TIMEOUT",
                                                  "Judging took longer than " + std::to_string(timeoutSeconds) +
                                                      "s and was stopped. Check for code that never finishes."));
            return;
        }

        if (run.outputTooLarge)
        {
            writeVerdict(jobId, mode, systemError("OUTPUT_LIMIT", "The program printed far too much output and was stopped. Check for a loop that keeps printing."));
            return;
        }

        json results;
        try
        {
            results = json::parse(run.output);
        }
        catch (const json::parse_error &e)
        {
            LOG_ERROR("Result parsing failed for job " << jobId << " (docker exit " << run.exitCode << "): " << e.what()
                                                       << ". Raw output: " << run.output.substr(0, 2000));
            writeVerdict(jobId, mode, systemError("JUDGE_ERROR", "The judge could not read the sandbox output. Please try again."));
            return;
        }
        if (run.exitCode != 0)
            LOG_WARNING("Docker exited with status " << run.exitCode << " for job " << jobId << " but produced a result");

        LOG_INFO("Job " << jobId << " processed");
        writeVerdict(jobId, mode, results);
    }
    catch (const std::exception &e)
    {
        LOG_ERROR("System error in JudgeWorker for job " << jobId << ": " << e.what());
        writeVerdict(jobId, mode, systemError("JUDGE_ERROR", "The judge hit an internal error. Please try again."));
    }
}

Submission JudgeWorker::parseSubmission(const std::string &jsonSubmissionData)
{
    auto j = json::parse(jsonSubmissionData);

    std::string libraryCode;
    if (j.contains("libraryCode") && !j["libraryCode"].is_null())
    {
        libraryCode = j["libraryCode"].get<std::string>();
    }

    std::string outputType = j.value("outputType", std::string("text"));
    std::string runtime = j.value("runtime", std::string("standard"));
    std::string runnerInput;
    if (j.contains("runnerInput") && !j["runnerInput"].is_null())
        runnerInput = j["runnerInput"].get<std::string>();

    // A systems job carries its whole runner payload in runnerInput; testCases
    // may be absent from the outer blob, so default it to empty.
    std::vector<TestCase> testCases;
    if (j.contains("testCases") && !j["testCases"].is_null())
        testCases = j["testCases"].get<std::vector<TestCase>>();

    return {
        j.value("code", std::string("")),
        j.value("language", std::string("")),
        testCases,
        j["mode"].get<std::string>(),
        libraryCode,
        outputType,
        runtime,
        runnerInput};
}
