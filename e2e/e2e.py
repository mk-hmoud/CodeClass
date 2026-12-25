#!/usr/bin/env python3
r"""End-to-end check of a running CodeClass stack: auth on the judge routes,
Run, Submit -> judge -> stored grade with nobody polling, compile errors,
lost-job cleanup, and the quiz path.

Expects the demo data from server/src/scripts/seedDemo.ts. Against the docker
compose stack (see .github/workflows/ci.yml for the full sequence):

    docker compose exec -T -e DEMO_PASSWORD=... server node dist/scripts/seedDemo.js
    python3 e2e/e2e.py --api http://localhost:8080/api --password ... \
        --sql "docker compose exec -T db psql -U \$DB_USER -d \$DB_NAME"

Exits non-zero if any check fails.
"""
import argparse
import json
import shlex
import subprocess
import sys
import time
import urllib.error
import urllib.request

parser = argparse.ArgumentParser()
parser.add_argument("--api", default="http://localhost:8080/api")
parser.add_argument("--sql", required=True, help="command that runs psql against the app database")
parser.add_argument("--password", required=True, help="the DEMO_PASSWORD the demo data was seeded with")
args = parser.parse_args()

SQL_CMD = shlex.split(args.sql) + ["-At", "-F", "|", "-v", "ON_ERROR_STOP=1", "-c"]
results = []


def check(name, cond, detail=""):
    results.append(bool(cond))
    print(("PASS " if cond else "FAIL ") + name + ("" if cond or not detail else f"  [{detail}]"), flush=True)


def req(method, path, body=None, token=None):
    r = urllib.request.Request(args.api + path, data=json.dumps(body).encode() if body is not None else None, method=method)
    r.add_header("Content-Type", "application/json")
    if token:
        r.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read() or b"null")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, raw.decode(errors="replace")


def sql(q):
    out = subprocess.run(SQL_CMD + [q], capture_output=True, text=True)
    if out.returncode != 0:
        raise RuntimeError(out.stderr)
    return out.stdout.strip()


def wait_for(fn, timeout=90):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(1)
    return fn()


def login(email):
    s, b = req("POST", "/auth/login", {"email": email, "password": args.password})
    if s != 200:
        sys.exit(f"login failed for {email}: {s} {b}")
    return b["data"]["token"]


def poll(path, token):
    def done():
        s, b = req("GET", path, token=token)
        if s != 200:
            return s, b
        return (s, b["data"]) if b["data"]["status"] != "pending" else None
    return wait_for(done) or (None, None)


student = login("student1@demo.invalid")
other = login("student2@demo.invalid")
instructor = login("instructor@demo.invalid")
aid, pid = map(int, sql("SELECT a.assignment_id, ap.problem_id FROM assignments a JOIN assignment_problems ap USING (assignment_id) WHERE a.title = 'Two Sum' ORDER BY a.assignment_id LIMIT 1").split("|"))
python_id = sql("SELECT language_id FROM languages WHERE name = 'python'")
# The runners pass a test case's input as argv.
good = "import sys\nt=int(sys.argv[1]);n=list(map(int,sys.argv[2:]))\nseen={}\nfor i,x in enumerate(n):\n    if t-x in seen: print(seen[t-x], i); break\n    seen[x]=i\n"

print("--- health")
st, health = wait_for(lambda: (lambda r: r if r[0] == 200 else None)(req("GET", "/health")), timeout=40) or (None, None)
check("health is ok with a live judge", st == 200 and health["judge"]["alive"], health)

print("--- failed logins are throttled")
victim = "nobody-%d@example.edu" % int(time.time())
codes = [req("POST", "/auth/login", {"email": victim, "password": "wrong"})[0] for _ in range(11)]
check("10 failures answered 401, the 11th 429", codes[:10] == [401] * 10 and codes[10] == 429, codes)

print("--- judge routes need a login")
check("run without token -> 401", req("POST", "/judge/run", {"code": "print(1)", "language": "python", "testCases": []})[0] == 401)
check("submit status without token -> 401", req("GET", "/judge/status/submit/1")[0] == 401)

print("--- run")
s, b = req("POST", "/judge/run", {"code": good, "language": "python", "assignmentId": aid, "problemId": pid,
                                   "testCases": [{"testCaseId": 1, "input": "9\n2 7 11 15", "expectedOutput": "0 1", "isPublic": True}]}, student)
check("run accepted", s == 202, (s, b))
job = b["data"]["jobId"]
s, b = poll(f"/judge/status/run/{job}", student)
check("run passes its test", s == 200 and b.get("status") == "completed" and b["metrics"]["passedTests"] == 1, (s, b))
check("someone else's run is hidden", req("GET", f"/judge/status/run/{job}", token=other)[0] == 404)

print("--- submit is graded with nobody polling")
s, b = req("POST", "/judge/submit", {"assignmentId": aid, "problemId": pid, "code": good, "language": "python"}, student)
check("submit accepted", s == 202, (s, b))
sid = b["data"]["submissionId"]
row = wait_for(lambda: (lambda r: r if r.split("|")[0] in ("completed", "error") and r.split("|")[3] else None)(
    sql(f"SELECT status, passed_tests, total_tests, coalesce(auto_score::text, '') FROM submissions WHERE submission_id = {sid}")))
check("graded in the background", row and row.startswith("completed|3|3|"), row)
s, b = req("GET", f"/judge/status/submit/{sid}", token=student)
check("owner sees the completed verdict", s == 200 and b["data"]["status"] == "completed", (s, b))
check("other student gets 404", req("GET", f"/judge/status/submit/{sid}", token=other)[0] == 404)

print("--- compile error")
s, b = req("POST", "/judge/submit", {"assignmentId": aid, "problemId": pid, "code": "def broken(:\n  pass", "language": "python"}, student)
sid2 = b["data"]["submissionId"]
s, b = poll(f"/judge/status/submit/{sid2}", student)
check("compile_error with the real message", b and b.get("status") == "compile_error" and b["error"]["errorMessage"] != "Compilation failed", b)
check("attempt given back", sql(f"SELECT count(*) FROM submission_attempts WHERE submission_id = {sid2}") == "0")

print("--- a job the judge lost is closed out")
sid3 = sql(f"INSERT INTO submissions (student_id, assignment_id, problem_id, language_id, code, status, submitted_at) "
           f"SELECT student_id, {aid}, {pid}, language_id, 'x', 'queued', now() - interval '30 minutes' "
           f"FROM submissions WHERE submission_id = {sid2} RETURNING submission_id").splitlines()[0]
check("marked error by the sweep", wait_for(lambda: sql(f"SELECT status FROM submissions WHERE submission_id = {sid3}") == "error", 20))

print("--- quiz")
quiz_id, qpid = map(int, sql(
    f"WITH q AS (INSERT INTO quizzes (classroom_id, instructor_id, title, time_limit_minutes, is_published) "
    f"SELECT a.classroom_id, c.instructor_id, 'E2E quiz', 30, true FROM assignments a JOIN classrooms c USING (classroom_id) "
    f"WHERE a.assignment_id = {aid} RETURNING quiz_id) "
    f"INSERT INTO quiz_problems (quiz_id, problem_id, points, problem_order) SELECT quiz_id, {pid}, 10, 1 FROM q "
    f"RETURNING quiz_id, quiz_problem_id").splitlines()[0].split("|"))
s, b = req("POST", f"/quizzes/{quiz_id}/sessions", {}, student)
check("quiz started", s == 200, (s, b))
sess = b["data"]["session_id"]
check("another student cannot submit into it", req("POST", f"/quizzes/sessions/{sess}/problems/{qpid}/submit", {"code": good, "languageId": python_id}, other)[0] == 404)
s, b = req("POST", f"/quizzes/sessions/{sess}/problems/{qpid}/submit", {"code": good, "languageId": python_id}, student)
check("quiz submit accepted", s == 202, (s, b))
qsid = b["data"]["submissionId"]
qrow = wait_for(lambda: (lambda r: r if r.startswith("completed") else None)(
    sql(f"SELECT status, passed_tests, total_tests, auto_score FROM quiz_submissions WHERE submission_id = {qsid}")))
check("quiz graded in the background", qrow == "completed|3|3|10.00", qrow)
sql(f"UPDATE quiz_sessions SET start_time = now() - interval '40 minutes' WHERE session_id = {sess}")
check("submit after the time limit -> 409", req("POST", f"/quizzes/sessions/{sess}/problems/{qpid}/submit", {"code": good, "languageId": python_id}, student)[0] == 409)

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
