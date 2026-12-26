#!/usr/bin/env python3
"""Runs the built judge against a real Redis, with a stand-in for the docker
command, and checks what it does with each job: which image it picks, what it
hands over, and that every job ends with a verdict on the right key.
(sandbox_test.py covers what happens inside the real images.)

    cmake -S judge -B judge/build && cmake --build judge/build
    docker run -d -p 6399:6379 redis:7-alpine
    python3 judge/tests/judge_test.py --redis-port 6399
"""
import argparse
import json
import os
import pathlib
import socket
import subprocess
import sys
import tempfile
import time
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser()
parser.add_argument("--redis-port", type=int, default=6379)
parser.add_argument("--judge", default=str(ROOT / "bin/judge"))
args, rest = parser.parse_known_args()

# Does what the job's "code" says instead of starting a container. Every call
# is written to calls.jsonl.
FAKE_DOCKER = """#!%s
import json, os, sys, time
here = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[1:]
job = sys.stdin.read() if argv[0] == "run" else ""
with open(os.path.join(here, "calls.jsonl"), "a") as f:
    f.write(json.dumps({"argv": argv, "stdin": job}) + "\\n")
if argv[0] == "ps":
    print(os.environ.get("FAKE_RUNNING", "").replace(",", "\\n"))
elif argv[0] == "run":
    code = json.loads(job).get("code", "")
    if code == "hang":
        time.sleep(60)
    elif code.startswith("sleep "):
        time.sleep(float(code.split()[1]))
    elif code == "flood":
        while True:
            sys.stdout.write("x" * 65536)
    elif code == "garbage":
        print("Segmentation fault")
        sys.exit(139)
    elif code == "not utf-8":
        sys.stdout.buffer.write(b'{"status":"completed","out":"\\xff"}')
        sys.exit(0)
    elif code == "silent":
        sys.exit(125)
    print(json.dumps({"status": "completed", "code": code}))
    sys.exit(3 if code == "result, then exit 3" else 0)
""" % sys.executable


class Redis:
    """The few commands needed here, over a plain socket."""

    def __init__(self, port):
        self.sock = socket.create_connection(("127.0.0.1", port), timeout=10)
        self.file = self.sock.makefile("rb")

    def close(self):
        self.file.close()
        self.sock.close()

    def __call__(self, *command):
        parts = [p if isinstance(p, bytes) else str(p).encode() for p in command]
        self.sock.sendall(b"*%d\r\n" % len(parts) + b"".join(b"$%d\r\n%s\r\n" % (len(p), p) for p in parts))
        return self.reply()

    def reply(self):
        line = self.file.readline()[:-2]
        kind, value = line[:1], line[1:]
        if kind == b"-":
            raise RuntimeError(value.decode())
        if kind == b":":
            return int(value)
        if kind == b"+":
            return value.decode()
        if int(value) < 0:
            return None
        if kind == b"$":
            return self.file.read(int(value) + 2)[:-2].decode()
        return [self.reply() for _ in range(int(value))]


def eventually(check, what, seconds=10):
    end = time.time() + seconds
    while time.time() < end:
        value = check()
        if value:
            return value
        time.sleep(0.02)
    raise AssertionError(f"timed out waiting for {what}")


class JudgeTest(unittest.TestCase):
    def setUp(self):
        self.redis = Redis(args.redis_port)
        self.addCleanup(self.redis.close)
        if self.redis("DBSIZE"):
            self.redis("FLUSHDB") if self.redis("GET", "judge:test") else self.fail("This Redis is not empty; give the test one of its own.")
        self.redis("SET", "judge:test", "1")
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        docker = pathlib.Path(self.dir.name, "docker")
        docker.write_text(FAKE_DOCKER)
        docker.chmod(0o755)
        self.jobs = 0

    def start(self, **env):
        log = open(pathlib.Path(self.dir.name, "log"), "w")
        self.addCleanup(log.close)
        judge = subprocess.Popen(
            [args.judge], stdout=log, stderr=log,
            env={"PATH": f"{self.dir.name}:{os.environ['PATH']}", "REDIS_HOST": "127.0.0.1", "REDIS_PORT": str(args.redis_port),
                 "JUDGE_THREADS": "4", "JUDGE_CONTAINER_TIMEOUT_SECONDS": "2", **env})
        self.addCleanup(judge.wait)
        self.addCleanup(judge.kill)
        return judge

    def put(self, data, queue="judge:queue"):
        self.jobs += 1
        job = f"job{self.jobs}"
        self.redis("HSET", f"judge:{job}", "data", data if isinstance(data, str) else json.dumps(data))
        self.redis("LPUSH", queue, job)
        return job

    def verdict(self, job, mode="submit"):
        return json.loads(eventually(lambda: self.redis("GET", f"judge:{mode}:verdict:{job}"), f"the verdict of {job}"))

    def judge(self, **job):
        job = {"mode": "submit", "language": "python", "code": "ok", "testCases": [], **job}
        return self.verdict(self.put(job), job["mode"])

    def calls(self, command):
        path = pathlib.Path(self.dir.name, "calls.jsonl")
        lines = path.read_text().splitlines() if path.exists() else []
        return [c for c in map(json.loads, lines) if c["argv"][0] == command]

    def finished(self):
        return self.redis("LLEN", "judge:processing_queue") == 0

    # ── one job ──────────────────────────────────────────────────────────────

    def test_hands_the_whole_job_to_the_sandbox(self):
        self.start()
        case = {"testCaseId": 7, "input": "1 2\n", "expectedOutput": "ğ ✓", "isPublic": False}
        self.judge(code="print('ü')", libraryCode="# lib", outputType="image", testCases=[case])
        self.assertEqual(json.loads(self.calls("run")[0]["stdin"]), {
            "language": "python", "code": "print('ü')", "libraryCode": "# lib", "outputType": "image", "testCases": [case]})

    def test_reads_missing_and_null_values_as_empty(self):
        self.start()
        self.judge(libraryCode=None, testCases=[{"testCaseId": 1, "input": None, "expectedOutput": None, "isPublic": True}, {"testCaseId": 2, "isPublic": True}])
        sent = json.loads(self.calls("run")[0]["stdin"])
        self.assertEqual((sent["libraryCode"], sent["outputType"]), ("", "text"))
        self.assertEqual([(t["input"], t["expectedOutput"]) for t in sent["testCases"]], [("", ""), ("", "")])

    def test_picks_the_image_for_the_language(self):
        self.start()
        images = {"python": "py", "javascript": "js", "typescript": "js", "c": "cpp", "cpp": "cpp", "sql": "sql"}
        for language in images:
            self.assertEqual(self.judge(language=language)["status"], "completed")
        self.assertEqual([c["argv"][-1] for c in self.calls("run")], [f"judge-{i}:latest" for i in images.values()])

    def test_passes_a_systems_job_on_unchanged(self):
        self.start()
        payload = '{"code": "ok",   "files": [], "extra": 1}'
        self.judge(runtime="systems", runnerInput=payload, language="c")
        [call] = self.calls("run")
        self.assertEqual((call["argv"][-1], call["stdin"]), ("judge-systems:latest", payload))

    def test_locks_the_sandbox_down(self):
        self.start(JUDGE_SANDBOX_RUNTIME="runsc")
        self.judge()
        line = " ".join(self.calls("run")[0]["argv"])
        for flag in ("--rm", "--read-only", "--network none", "--cap-drop ALL", "--security-opt no-new-privileges",
                     "--pids-limit 64", "--memory=256m", "--memory-swap 256m", "--cpus=0.5", "--runtime=runsc"):
            self.assertIn(flag, line)

    def test_ignores_an_unsafe_runtime_name(self):
        self.start(JUDGE_SANDBOX_RUNTIME="x --privileged")
        self.judge()
        self.assertNotIn("--runtime", " ".join(self.calls("run")[0]["argv"]))

    # ── verdicts ─────────────────────────────────────────────────────────────

    def test_stores_the_result_for_an_hour_and_cleans_up(self):
        self.start()
        job = self.put({"mode": "run", "language": "python", "code": "ok"})
        self.assertEqual(self.verdict(job, "run"), {"status": "completed", "code": "ok"})
        self.assertIsNone(self.redis("GET", f"judge:submit:verdict:{job}"))
        eventually(self.finished, "the job to leave the processing queue")
        for key in (f"judge:run:verdict:{job}", f"judge:{job}"):
            eventually(lambda: 3500 < self.redis("TTL", key) <= 3600, f"{key} to expire in an hour")

    def test_keeps_a_result_when_docker_reports_an_error_after_it(self):
        self.start()
        self.assertEqual(self.judge(code="result, then exit 3")["status"], "completed")

    def test_every_failure_ends_with_a_verdict(self):
        self.start()
        for job, error in (
            ({"code": "garbage"}, "JUDGE_ERROR"),
            ({"code": "silent"}, "JUDGE_ERROR"),
            ({"code": "not utf-8"}, "JUDGE_ERROR"),
            ({"language": "cobol"}, "JUDGE_ERROR"),
            ({"testCases": [{"input": "no id"}]}, "JUDGE_ERROR"),
            ({"code": "flood"}, "OUTPUT_LIMIT"),
            ({"code": "hang"}, "JUDGE_TIMEOUT"),
        ):
            with self.subTest(job):
                verdict = self.judge(**job)
                self.assertEqual((verdict["status"], verdict["error"]["errorType"]), ("system_error", error))
                self.assertTrue(verdict["error"]["errorMessage"])
        eventually(self.finished, "the jobs to leave the processing queue")

    def test_answers_an_unreadable_job_on_both_keys(self):
        self.start()
        for data in ("not json", '{"language": "python"}'):
            job = self.put(data)
            for mode in ("run", "submit"):
                self.assertEqual(self.verdict(job, mode)["status"], "system_error")

    def test_kills_the_container_of_a_job_that_hangs(self):
        self.start()
        self.judge(code="hang")
        name = self.calls("run")[0]["argv"]
        self.assertEqual([c["argv"] for c in self.calls("kill")], [["kill", name[name.index("--name") + 1]]])

    def test_says_so_when_docker_is_missing(self):
        pathlib.Path(self.dir.name, "docker").unlink()
        self.start(PATH=self.dir.name)
        self.assertEqual(self.judge()["error"]["errorType"], "JUDGE_ERROR")

    # ── the queue ────────────────────────────────────────────────────────────

    def test_takes_only_as_many_jobs_as_it_has_workers(self):
        self.start(JUDGE_THREADS="2")
        jobs = [self.put({"mode": "submit", "language": "python", "code": "sleep 0.7"}) for _ in range(5)]
        eventually(lambda: self.redis("LLEN", "judge:processing_queue") == 2, "two jobs to start")
        time.sleep(0.2)
        self.assertEqual((self.redis("LLEN", "judge:processing_queue"), self.redis("LLEN", "judge:queue")), (2, 3))
        for job in jobs:
            self.assertEqual(self.verdict(job)["status"], "completed")

    def test_judges_the_oldest_job_first(self):
        jobs = [self.put({"mode": "submit", "language": "python", "code": str(i)}) for i in range(4)]
        self.start(JUDGE_THREADS="1")
        self.verdict(jobs[-1])
        self.assertEqual([json.loads(c["stdin"])["code"] for c in self.calls("run")], ["0", "1", "2", "3"])

    def test_picks_up_what_a_crashed_judge_left(self):
        old = [self.put({"mode": "submit", "language": "python", "code": f"old {i}"}, "judge:processing_queue") for i in range(2)]
        new = self.put({"mode": "submit", "language": "python", "code": "new"})
        self.start(JUDGE_THREADS="1", FAKE_RUNNING="abc,def")
        for job in (*old, new):
            self.verdict(job)
        self.assertEqual([c["argv"][1] for c in self.calls("kill")], ["abc", "def"])
        self.assertEqual(json.loads(self.calls("run")[-1]["stdin"])["code"], "new")

    def test_goes_on_after_a_job_whose_data_is_gone(self):
        self.start()
        self.redis("LPUSH", "judge:queue", "ghost")
        self.assertEqual(self.judge()["status"], "completed")
        eventually(self.finished, "the ghost to leave the processing queue")

    def test_shows_that_it_is_alive(self):
        self.start()
        eventually(lambda: self.redis("GET", "judge:heartbeat"), "the heartbeat")
        eventually(lambda: 0 < self.redis("TTL", "judge:heartbeat") <= 30, "the heartbeat to expire")

    def test_uses_the_default_for_an_unusable_number_of_workers(self):
        for threads in ("", "0", "-1", "many"):
            with self.subTest(threads):
                judge = self.start(JUDGE_THREADS=threads)
                self.assertEqual(self.judge()["status"], "completed")
                judge.kill()
                judge.wait()


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0], *rest])
