FROM python:3.15-alpine

RUN adduser -D judge

WORKDIR /home/judge

COPY sandbox.py runner.py ./

# The judge overrides this with root, so the runner can hand student code to
# another user (see sandbox.py).
USER judge

ENTRYPOINT ["python3", "runner.py"]