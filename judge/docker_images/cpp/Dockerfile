FROM alpine:3.25

RUN apk add --no-cache g++ python3 libpng-dev

RUN adduser -D runner

WORKDIR /home/runner

COPY sandbox.py runner.py /

# The judge overrides this with root, so the runner can hand student code to
# another user (see sandbox.py).
USER runner

ENTRYPOINT ["python3", "/runner.py"]