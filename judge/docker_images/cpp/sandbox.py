"""Keeps student code apart from the runner that grades it.

The runner is PID 1 in the container, as root with only the capabilities to
switch user and to kill. Everything the student wrote is built and run as
STUDENT_UID, which cannot open the runner's output, memory or stdin through
/proc, or signal it. Without that, a submission can print its own verdict.

If the container was not started as root, everything runs as the current user:
fine for trying a runner by hand, not for grading.

This file is copied into each Python runner's folder, because each folder is its
own Docker build. judge/tests/sandbox_test.py checks that the copies match.
"""
import os
import selectors
import signal
import subprocess
import tempfile
import time
from contextlib import contextmanager

STUDENT_UID = 1000
MAX_OUTPUT_BYTES = 8 * 1024 * 1024
TOO_MUCH_OUTPUT = "Too much output: the program was stopped. Check for a loop that keeps printing."


def _separate():
    return os.geteuid() == 0


@contextmanager
def as_student():
    """File access as the student. Only use while no student process is alive."""
    if not _separate():
        yield
        return
    os.setegid(STUDENT_UID)
    os.seteuid(STUDENT_UID)
    try:
        yield
    finally:
        os.seteuid(0)
        os.setegid(0)


def make_workdir(files):
    """A directory owned by the student holding `files` (relative path -> text)."""
    with as_student():
        workdir = tempfile.mkdtemp(dir="/tmp")
        os.chmod(workdir, 0o755)
        for rel, content in files.items():
            path = os.path.join(workdir, rel)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as f:
                f.write(content)
    return workdir


def _set_oom_score(value):
    try:
        with open("/proc/self/oom_score_adj", "w") as f:
            f.write(str(value))
    except OSError:
        pass


def kill_leftovers():
    """Ends every process the student left behind, so none reaches into the next
    test. Only as PID 1 of a container: elsewhere -1 means the whole session."""
    if os.getpid() != 1:
        return
    for _ in range(50):
        try:
            os.kill(-1, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
        try:
            while os.waitpid(-1, os.WNOHANG)[0]:
                pass
        except ChildProcessError:
            return
        time.sleep(0.01)


class Result:
    def __init__(self):
        self.returncode = None
        self.stdout = ""
        self.stderr = ""
        self.timed_out = False
        self.too_much_output = False


def _text(data):
    return data.decode("utf-8", "replace").replace("\r\n", "\n").replace("\r", "\n")


def run(cmd, cwd, timeout, stdin="", env=None, preexec_fn=None, shell=False,
        send_signal=None, signal_after=0.0):
    """Runs a command as the student. `send_signal` is delivered after
    `signal_after` seconds if it is still running; `timeout` counts from there."""
    result = Result()
    full_env = dict(os.environ if env is None else env)
    full_env["HOME"] = "/tmp"
    ids = {"user": STUDENT_UID, "group": STUDENT_UID, "extra_groups": []} if _separate() else {}

    # The child inherits the score: if memory runs out, the student's program
    # goes first and the runner survives to report it.
    _set_oom_score(1000)
    try:
        proc = subprocess.Popen(
            cmd, cwd=cwd, env=full_env, shell=shell, preexec_fn=preexec_fn,
            stdin=subprocess.PIPE if stdin else subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, **ids)
    finally:
        _set_oom_score(0)

    start = time.monotonic()
    signal_at = start + signal_after if send_signal else None
    deadline = start + (signal_after if send_signal else 0) + timeout
    chunks = {proc.stdout: [], proc.stderr: []}
    size = 0
    pending = stdin.encode()
    try:
        with selectors.DefaultSelector() as sel:
            for pipe in chunks:
                os.set_blocking(pipe.fileno(), False)
                sel.register(pipe, selectors.EVENT_READ)
            if proc.stdin:
                os.set_blocking(proc.stdin.fileno(), False)
                sel.register(proc.stdin, selectors.EVENT_WRITE)

            # Until it has closed its output and exited.
            while True:
                now = time.monotonic()
                if signal_at is not None and now >= signal_at:
                    signal_at = None
                    if proc.poll() is None:
                        proc.send_signal(send_signal)
                if now >= deadline:
                    result.timed_out = True
                    break
                reading = any(not pipe.closed for pipe in chunks)
                if not reading and proc.poll() is not None:
                    break
                wait = min(deadline, signal_at or deadline) - now
                if not reading:
                    time.sleep(min(wait, 0.01))
                    continue
                for key, _ in sel.select(max(wait, 0)):
                    pipe = key.fileobj
                    if pipe is proc.stdin:
                        try:
                            pending = pending[os.write(pipe.fileno(), pending[:65536]):]
                        except BlockingIOError:
                            continue
                        except BrokenPipeError:
                            pending = b""
                        if not pending:
                            sel.unregister(pipe)
                            pipe.close()
                        continue
                    data = os.read(pipe.fileno(), 65536)
                    if not data:
                        sel.unregister(pipe)
                        pipe.close()
                        continue
                    chunks[pipe].append(data)
                    size += len(data)
                if size > MAX_OUTPUT_BYTES:
                    result.too_much_output = True
                    break
    finally:
        if proc.poll() is None:
            proc.kill()
        proc.wait()
        for pipe in (proc.stdin, proc.stdout, proc.stderr):
            if pipe and not pipe.closed:
                try:
                    pipe.close()
                except OSError:
                    pass
        kill_leftovers()

    result.returncode = proc.returncode
    result.stdout = _text(b"".join(chunks[proc.stdout]))
    result.stderr = _text(b"".join(chunks[proc.stderr]))
    if result.too_much_output:
        result.stdout = result.stdout[:10000]
        result.stderr = TOO_MUCH_OUTPUT
    return result
