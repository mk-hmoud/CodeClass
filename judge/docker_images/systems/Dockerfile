FROM python:3.11-slim

# Toolchain + the common utilities a systems-programming lab needs available to
# student programs (exec/popen targets) and, later, to the interactive shell.
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential coreutils procps nano \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m judge
# Not the home folder: that is private to its owner, and the runner starts as a
# root without the power to read past permissions.
WORKDIR /runner
COPY sandbox.py runner.py ./
# The judge overrides this with root, so the runner can hand student code to
# another user (see sandbox.py).
USER judge

# The batch judge entrypoint. The lab-shell service overrides this with a PTY
# bash session (see Milestone C), reusing the same image and isolation.
ENTRYPOINT ["python3", "runner.py"]
