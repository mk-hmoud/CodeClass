FROM python:3.15-alpine

RUN adduser -D judge

WORKDIR /home/judge

COPY --chown=judge:judge runner.py .

USER judge

ENTRYPOINT ["python3", "runner.py"]
