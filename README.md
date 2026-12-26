# CodeClass

CodeClass is a classroom platform for programming courses. Instructors write problems and group them into assignments and live quizzes. Students solve problems in an in-browser editor and have their code judged against the test cases in isolated sandboxes.

## How it fits together

```
browser ─► client (React SPA, nginx :8080) ─/api─► server (Express, :5000)
                                                     │   │
                                          Postgres ◄─┘   └─► Redis ◄── judge (C++)
                                                                         │ docker socket
                                                                         ▼
                                     sandbox containers: judge-py / judge-cpp / judge-js /
                                                         judge-sql / judge-systems
```

| Part | Where | What |
|---|---|---|
| Client | `client/` | Vite, React 18, TypeScript, shadcn/ui, Monaco editor |
| Server | `server/` | Express and TypeScript on `pg`; routes → controllers → models |
| Judge | `judge/` | C++ worker: takes jobs from Redis and runs each one in a locked-down container |
| Sandboxes | `judge/docker_images/*` | One image per runtime: Python, C/C++, JS/TS, SQL, systems (multi-file C builds) |

**A submission's path:** the server records the submission and pushes a job onto the Redis list `judge:queue`. The judge runs the job in a sandbox with no network, a read-only filesystem, no capabilities, and memory, CPU, process and time limits, then writes a verdict to `judge:submit:verdict:<id>`. A background finalizer in the server (`server/src/services/grading/Finalizer.ts`) stores the results and the grade, whether or not anyone is watching. The editor polls the status route to show the outcome.

## Running it

### With Docker Compose (how production runs)

```bash
cp .env.example .env              # then set JWT_SECRET (openssl rand -hex 32) and the DB password
./judge/scripts/fetch_deps.sh     # judge C++ dependencies (pinned versions)
docker compose --profile runners build
docker compose up -d
```

The app is on http://localhost:8080. On first start the server creates the database schema itself. For demo accounts and data:

```bash
docker compose exec server node dist/scripts/seedDemo.js
```

It prints a random password for the demo accounts (set `DEMO_PASSWORD` to choose one). It replaces all existing data, so it refuses to run on a database with real accounts. `dist/scripts/seedAdmin.js` creates the admin account the same way.

### HTTPS

For a server with a public IP address and port 443 free, no domain needed. Add to `.env`:

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.https.yml
SITE_IP=203.0.113.7   # the server's address
```

Then `docker compose up -d`. Caddy gets a free Let's Encrypt certificate for the address and renews it every few days. The site is then on `https://<SITE_IP>`; port 8080 keeps working without encryption.

### For development

Needs Node 20, Docker, Redis, `g++` and `cmake`.

```bash
./build.sh   # deps, judge binary, sandbox images, a Postgres container, npm installs
./run.sh     # judge + server (nodemon) + client (vite) together
```

`.env` lives at the repo root, and the server reads it in development too.

## Configuration

| Variable | Used by | Notes |
|---|---|---|
| `JWT_SECRET` | server | **Required.** The server refuses to start without it, or if it is still the example placeholder. |
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` | server | Postgres |
| `REDIS_HOST` `REDIS_PORT` | server, judge | |
| `PORT`, `FRONTEND_URL`, `NODE_ENV`, `LOG_LEVEL` | server | `FRONTEND_URL` is the allowed CORS origin. `LOG_LEVEL` is `info` unless set; `debug` shows every step of a request |
| `AI_BASE_URL` `AI_API_KEY` `AI_MODEL` | server | Optional. Any OpenAI-compatible endpoint for AI problem drafting. |
| `RATE_LIMIT_RUN_PER_MIN` (30), `RATE_LIMIT_SUBMIT_PER_MIN` (10), `RATE_LIMIT_PREVIEW_PER_MIN` (30), `RATE_LIMIT_QUIZ_SUBMIT_PER_MIN` (10), `RATE_LIMIT_AI_PER_MIN` (10), `RATE_LIMIT_JOIN_PER_MIN` (10) | server | Per-user limits |
| `JUDGE_MAX_ACTIVE_RUNS_PER_USER` (3) | server | Practice runs one user may have in progress |
| `JUDGE_RUN_QUEUE_LIMIT` (100) | server | Above this many waiting jobs, Run is refused; Submit still works |
| `JUDGE_LOG_LEVEL` (`info`) | judge | `debug` adds lines for every job |
| `JUDGE_THREADS` (4 × cores) | judge | Concurrent sandboxes |
| `JUDGE_CONTAINER_TIMEOUT_SECONDS` (300) | judge | Hard cap on one sandbox run; practice runs stop after 90 s at most |
| `JUDGE_SANDBOX_RUNTIME` | judge | `runsc` runs the sandboxes under gVisor (install it once with `sudo ops/gvisor/install.sh`); empty uses Docker's default |
| `BACKUP_KEEP_DAYS` (30), `BACKUP_UID`/`BACKUP_GID` (1000) | backup | Retention, and the owner of the dump files |
| `VITE_API_URL` | client (build time) | `/api` behind the bundled nginx |

## Logs

The server writes one line per request with the address, status, duration and user, plus a line for anything that changes grades, accounts or classes. Every line of a request has the same `requestId`. When the server fails, the user's error message shows that id as "error code": `docker compose logs server | grep <code>` finds what happened.

## Health and backups

`GET /api/health` needs no login. It answers 200 when Postgres and Redis are reachable, the judge's heartbeat is fresh and no submission has waited more than 10 minutes, and 503 with a list of problems otherwise. Point an uptime monitor at it.

The `backup` service writes a `pg_dump` of the database to `backups/` once a day and deletes dumps older than `BACKUP_KEEP_DAYS` (30). The dumps stay on the same machine; run `ops/backup/pull.sh <ssh-host>` daily from another computer to keep a copy there. To restore one:

```bash
docker compose exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" --clean --if-exists < backups/codeclass-<stamp>.dump
```

## Database changes

`server/db/schema.sql` is the full current schema. Every change also gets a dated file in `server/db/migrations/`. The server applies new migration files at startup, in filename order, and records them in `schema_migrations`. When you change the schema:

1. Add `server/db/migrations/YYYY-MM-DD_what.sql`. Make it safe to re-run (`IF NOT EXISTS` and similar).
2. Make the same change in `schema.sql`, so fresh installs match.

## Tests and CI

```bash
# server: unit tests plus Postgres-backed tests (needs a Postgres; see server/test/globalSetup.ts)
docker run -d --rm --name cc-test-pg -e POSTGRES_USER=cc -e POSTGRES_PASSWORD=cc -p 127.0.0.1:55432:5432 postgres:16-alpine
cd server && npm test

# client
cd client && npm run typecheck && npm run lint && npm test

# end to end, against a running compose stack with demo data
python3 e2e/e2e.py --api http://localhost:8080/api --sql "docker compose exec -T db psql -U user -d codeclass"
```

GitHub Actions (`.github/workflows/ci.yml`) runs all of these on every push and pull request. It ends by building the whole compose stack and running the end-to-end suite against it.
