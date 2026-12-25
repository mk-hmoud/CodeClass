#!/usr/bin/env python3
"""Runner for systems-programming problems (Milestone A).

Reads one JSON job on stdin:
  { "files":   [{"path": "main.c", "content": "..."}],  # student + provided files
    "buildCommand": "gcc main.c util.c -pthread -o app",
    "entrypoint":   "./app",
    "testCases": [
       { "testCaseId": 1, "args": ["x"], "stdin": "hello\n",
         "env": {"GREETING": "RESULT"}, "expectedOutput": "RESULT: HELLO",
         "compare": "exact", "isPublic": true } ] }

Writes the verdict JSON on stdout. Runs inside the sandbox container, so the
docker flags (read-only root, /tmp tmpfs exec, --network none, pids/mem/cpu
caps) are the real isolation; this adds the per-test timeout, stdin and env.
"""
import json, os, re, signal as signalmod, sys, time

from sandbox import TOO_MUCH_OUTPUT, as_student, make_workdir, run

BUILD_TIMEOUT = 20
RUN_TIMEOUT = 10
SOURCE_SUFFIXES = (".c", ".h", ".cc", ".cpp", ".hpp", ".s", ".S")
BASE_ENV = {"PATH": "/usr/bin:/bin", "LANG": "C.UTF-8"}

# Signals a test may ask the runner to deliver mid-run (for signal-handling
# problems). Restricted to a known-safe set.
SIGNALS = {
    "SIGINT": signalmod.SIGINT, "SIGTERM": signalmod.SIGTERM,
    "SIGHUP": signalmod.SIGHUP, "SIGQUIT": signalmod.SIGQUIT,
    "SIGUSR1": signalmod.SIGUSR1, "SIGUSR2": signalmod.SIGUSR2,
}


def normalize(s: str) -> str:
    return "\n".join(line.rstrip() for line in s.strip().splitlines())


def compare(actual: str, expected: str, mode: str) -> bool:
    a = normalize(actual)
    if mode == "unordered":
        return sorted(a.splitlines()) == sorted(normalize(expected).splitlines())
    if mode == "regex":
        # Every non-empty line of `expected` is a regex that must be found in the
        # output. Tolerates volatile values (PIDs) and fork interleaving: assert
        # the decisive lines, not the whole transcript.
        for pat in expected.splitlines():
            pat = pat.strip()
            if not pat:
                continue
            if re.search(pat, a, re.MULTILINE) is None:
                return False
        return True
    return a == normalize(expected)


def main() -> None:
    try:
        job = json.load(sys.stdin)
    except json.JSONDecodeError:
        print(json.dumps({"status": "error", "error": "Invalid JSON input"}))
        return

    files = job.get("files", [])
    workdir = make_workdir({f["path"]: f["content"] for f in files})

    build = run(job["buildCommand"], cwd=workdir, timeout=BUILD_TIMEOUT, env=BASE_ENV, shell=True)
    if build.timed_out:
        print(json.dumps({"status": "compile_error",
                          "error": {"errorType": "BUILD_TIMEOUT",
                                    "errorMessage": f"build exceeded {BUILD_TIMEOUT}s",
                                    "fullError": ""}}))
        return
    if build.returncode != 0:
        msg = build.stderr.strip().splitlines()[0] if build.stderr.strip() else "build failed"
        print(json.dumps({"status": "compile_error",
                          "error": {"errorType": "BUILD_FAILED",
                                    "errorMessage": msg, "fullError": build.stderr}}))
        return

    # The program no longer needs the hidden sources, so it does not get to read
    # them. Hidden data files stay: a test may depend on them.
    with as_student():
        for f in files:
            if f.get("hidden") and f["path"].endswith(SOURCE_SUFFIXES):
                try:
                    os.remove(os.path.join(workdir, f["path"]))
                except OSError:
                    pass

    results, passed = [], 0
    entry = job["entrypoint"]
    for idx, tc in enumerate(job.get("testCases", [])):
        tid = tc.get("testCaseId", idx)
        expected = tc.get("expectedOutput", "")
        env = dict(BASE_ENV); env.update(tc.get("env") or {})
        cmd = ([entry] if entry.startswith((".", "/")) else ["./" + entry]) + list(tc.get("args") or [])
        r = {"testCaseId": tid, "isPublic": tc.get("isPublic", True),
             "expectedOutput": expected, "actual": None, "status": None,
             "error": None, "executionTime": None}
        try:
            signal_name = tc.get("signal")
            t0 = time.monotonic()
            p = run(cmd, cwd=workdir, timeout=RUN_TIMEOUT, stdin=tc.get("stdin") or "", env=env,
                    send_signal=SIGNALS.get(signal_name, signalmod.SIGINT) if signal_name else None,
                    signal_after=(tc.get("signalAfterMs") or 1000) / 1000.0)
            rc, out, err = p.returncode, p.stdout, p.stderr
            r["executionTime"] = int((time.monotonic() - t0) * 1000)
            r["actual"] = normalize(out)
            if p.timed_out:
                r["status"] = "timeout"; r["error"] = f"exceeded {RUN_TIMEOUT}s"
            elif p.too_much_output:
                r["status"] = "runtime_error"; r["error"] = TOO_MUCH_OUTPUT
            elif rc != 0:
                r["status"] = "runtime_error"
                r["error"] = (err or f"exited {rc}").strip()[:400]
            elif compare(out, expected, tc.get("compare", "exact")):
                r["status"] = "passed"; passed += 1
            else:
                r["status"] = "failed"
                r["error"] = f"Expected: {normalize(expected)!r}, Got: {normalize(out)!r}"
        except OSError as e:
            r["status"] = "runtime_error"; r["error"] = f"Could not start the program: {e.strerror}"
        results.append(r)

    print(json.dumps({"status": "completed", "testResults": results,
                      "metrics": {"passedTests": passed, "totalTests": len(results)}}))


if __name__ == "__main__":
    main()
