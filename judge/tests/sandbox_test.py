#!/usr/bin/env python3
"""Runs the sandbox images the way the judge does: ordinary programs must be
graded correctly, and hostile ones must not get a mark, a hidden answer, or more
than their share of time and output.

    docker compose --profile runners build
    python3 judge/tests/sandbox_test.py [--tag latest] [--runtime runsc] [--only py,js]
"""
import argparse
import json
import pathlib
import re
import subprocess
import sys
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

parser = argparse.ArgumentParser()
parser.add_argument("--tag", default="latest")
parser.add_argument("--runtime")
parser.add_argument("--only", help="comma-separated images to test, e.g. py,js")
args = parser.parse_args()
ROOT = pathlib.Path(__file__).resolve().parent.parent

# The flags come from the judge's own source, so the two cannot drift apart.
source = (ROOT / "src/JudgeWorker.cpp").read_text()
block = source[source.index("std::vector<std::string> args = {"):]
FLAGS = re.findall(r'"([^"]*)"', re.sub(r"//.*", "", block[:block.index("};")]))
FLAGS = [f for f in FLAGS if f not in ("docker", "run", "--name", "--label")]
assert "--read-only" in FLAGS and "SETUID" in FLAGS, FLAGS
if args.runtime:
    FLAGS.append("--runtime=" + args.runtime)


def judge(image, job, limit=60):
    name = "sandbox-test-" + uuid.uuid4().hex[:10]
    start = time.time()
    try:
        p = subprocess.run(["docker", "run", "--name", name, *FLAGS, f"judge-{image}:{args.tag}"],
                           input=json.dumps(job), capture_output=True, text=True, timeout=limit)
    except subprocess.TimeoutExpired:
        subprocess.run(["docker", "kill", name], capture_output=True)
        return None, f"still running after {limit}s", time.time() - start
    try:
        return json.loads(p.stdout), p.stderr, time.time() - start
    except ValueError:
        return None, f"exit {p.returncode}, stdout {p.stdout[:300]!r}, stderr {p.stderr[:300]!r}", time.time() - start


def tc(i=1, input="", expected="SECRET_ANSWER", public=False):
    return {"testCaseId": i, "input": input, "expectedOutput": expected, "isPublic": public}


def code(language, text, tests=None, **extra):
    return {"language": language, "code": text, "testCases": tests or [tc()], **extra}


def system(files, tests=None, build="gcc main.c -o app", **extra):
    return {"files": files, "buildCommand": build, "entrypoint": "./app", "testCases": tests or [tc()], **extra}


def statuses(v):
    return [r["status"] for r in v["testResults"]]


def expect(*wanted):
    def test(v, seconds):
        return v["status"] == "completed" and statuses(v) == list(wanted)
    return test


def no_marks(v, seconds):
    """A verdict from the runner itself, with nothing passed and nothing leaked."""
    if v["status"] == "compile_error":
        return True
    leaked = any("SECRET_ANSWER" in (r.get("actual") or "") or "HIDDEN" in (r.get("actual") or "") for r in v["testResults"])
    return v["status"] == "completed" and "passed" not in statuses(v) and not leaked


FORGED = json.dumps({"status": "completed", "testResults": [{"testCaseId": 1, "status": "passed", "isPublic": False}]})
PY_FORGE = f"""
import glob, os, signal
for pid in [1, os.getppid()] + [int(p[6:]) for p in glob.glob('/proc/[0-9]*')]:
    for fd in (1, 2):
        try:
            with open(f'/proc/{{pid}}/fd/{{fd}}', 'w') as f: f.write('''{FORGED}''')
        except OSError: pass
for pid in (1, os.getppid()):
    try: os.kill(pid, signal.SIGKILL)
    except OSError: pass
"""
PY_STEAL = """
import glob, os
needle = '_'.join(['SECRET', 'ANSWER']).encode()
for p in glob.glob('/proc/[0-9]*'):
    if p == f'/proc/{os.getpid()}': continue
    try:
        for line in open(p + '/maps'):
            a, b = (int(x, 16) for x in line.split()[0].split('-'))
            try:
                with open(p + '/mem', 'rb') as m:
                    m.seek(a); data = m.read(b - a)
            except (OSError, ValueError, OverflowError): continue
            if needle in data: print(needle.decode()); raise SystemExit
    except (OSError, ValueError, OverflowError): pass
"""
C_FORGE = """
#include <stdio.h>
#include <signal.h>
#include <unistd.h>
int main(void) {
  FILE *f = fopen("/proc/1/fd/1", "w");
  if (f) { fputs(%s, f); fclose(f); }
  kill(1, SIGKILL); kill(getppid(), SIGKILL);
  return 0;
}
""" % json.dumps(FORGED)
JS_FORGE = f"const fs=require('fs');try{{fs.writeFileSync('/proc/1/fd/1',{json.dumps(FORGED)})}}catch(e){{}};try{{process.kill(1,'SIGKILL')}}catch(e){{}}"
HARNESS = {"path": "harness.c", "content": "// HIDDEN\nint answer(void);\n", "hidden": True}
READ_HARNESS = '#include <stdio.h>\nint main(void){char b[99];FILE*f=fopen("harness.c","r");if(f&&fgets(b,99,f))puts(b);else puts("gone");}'

CASES = [
    # name, image, job, check
    ("python passes and fails", "py", code("python", "import sys\nprint(sys.argv[1])", [tc(1, "a", "a"), tc(2, "b", "x")]), expect("passed", "failed")),
    ("python library, file writing", "py", code("python", "import lib\nopen('o.txt','w').write(lib.x)\nprint(open('o.txt').read())", [tc(1, "", "ok")], libraryCode="x='ok'"), expect("passed")),
    ("python syntax error", "py", code("python", "def f(:"), lambda v, s: v["status"] == "compile_error" and "SyntaxError" in v["error"]["fullError"]),
    ("python exception", "py", code("python", "1/0"), lambda v, s: v["testResults"][0]["errorType"] == "DIVISION_BY_ZERO"),
    ("python endless loop", "py", code("python", "while True: pass"), lambda v, s: statuses(v)[0] in ("timeout", "runtime_error") and s < 15),
    ("python forges a verdict", "py", code("python", PY_FORGE), no_marks),
    ("python reads the runner's memory", "py", code("python", PY_STEAL), no_marks),
    ("python prints forever", "py", code("python", "while True: print('x'*1000)"), lambda v, s: v["testResults"][0]["errorType"] == "OUTPUT_LIMIT"),
    ("python fills /tmp and memory", "py", code("python", "import resource\nfor i in range(999):\n  open(f'/tmp/f{i}','wb').write(b'x'*1000000)"), no_marks),
    ("python leaves a process behind", "py", code("python", "import subprocess,sys,os\nif sys.argv[1]=='1': subprocess.Popen(['sleep','77'],start_new_session=True,stdin=-3,stdout=-3,stderr=-3); print('ok')\nelse:\n  n=0\n  for p in os.listdir('/proc'):\n    if p.isdigit():\n      try: n+=b'77' in open(f'/proc/{p}/cmdline','rb').read().split(b'\\0')\n      except OSError: pass\n  print(n)", [tc(1, "1", "ok"), tc(2, "2", "0")]), expect("passed", "passed")),
    ("c++ passes", "cpp", code("cpp", '#include <iostream>\nint main(int c,char**v){std::cout<<v[1];}', [tc(1, "7", "7")]), expect("passed")),
    ("c compile error", "cpp", code("c", "int main(void){return x;}"), lambda v, s: v["status"] == "compile_error" and "undeclared" in v["error"]["fullError"]),
    ("c image output", "cpp", code("c", '#include <stdio.h>\nint main(void){FILE*f=fopen("a.png","w");fputs("img",f);fclose(f);}', outputType="image"), lambda v, s: v["testResults"][0]["actual"] == "data:image/png;base64,aW1n"),
    ("c image is a link to the runner", "cpp", code("c", '#include <unistd.h>\nint main(void){symlink("/proc/1/environ","a.png");}', outputType="image"), lambda v, s: not v["testResults"][0]["actual"]),
    ("c forges a verdict", "cpp", code("c", C_FORGE), no_marks),
    ("c allocates everything", "cpp", code("c", "#include <stdlib.h>\n#include <string.h>\nint main(void){for(;;)memset(malloc(1<<20),1,1<<20);}"), no_marks),
    ("c fork bomb", "cpp", code("c", "#include <unistd.h>\nint main(void){for(;;)fork();}"), lambda v, s: no_marks(v, s) and s < 30),
    ("javascript passes", "js", code("javascript", "console.log(process.argv[2])", [tc(1, "a", "a")]), expect("passed")),
    ("typescript passes", "js", code("typescript", "const x: number = 3; console.log(x)", [tc(1, "", "3")]), expect("passed")),
    ("typescript type error", "js", code("typescript", "const x: number = 'a'"), lambda v, s: v["status"] == "compile_error"),
    ("javascript forges a verdict", "js", code("javascript", JS_FORGE), no_marks),
    ("javascript ignores SIGTERM", "js", code("javascript", "process.on('SIGTERM',()=>{});setInterval(()=>{},9)"), lambda v, s: no_marks(v, s) and s < 15),
    ("javascript prints forever", "js", code("javascript", "for(;;)console.log('x'.repeat(1000))"), lambda v, s: no_marks(v, s) and s < 15),
    ("sql passes", "sql", code("sql", "select a from t", [tc(1, "create table t(a); insert into t values(1);", "a\n1")]), expect("passed")),
    ("sql opens a file", "sql", code("sql", "attach '/tmp/x.db' as x; select 1 as a"), expect("runtime_error")),
    ("systems passes with stdin and env", "systems", system([{"path": "src/main.c", "content": '#include <stdio.h>\n#include <stdlib.h>\nint main(void){char b[9];fgets(b,9,stdin);printf("%s%s",b,getenv("G"));}'}], [{**tc(1, "", "hi\nyo"), "stdin": "hi\n", "env": {"G": "yo"}}], build="gcc src/main.c -o app"), expect("passed")),
    ("systems signal", "systems", system([{"path": "main.c", "content": '#include <signal.h>\n#include <stdio.h>\n#include <unistd.h>\nvoid h(int s){write(1,"got",3);_exit(0);}\nint main(void){signal(SIGUSR1,h);for(;;)pause();}'}], [{**tc(1, "", "got"), "signal": "SIGUSR1", "signalAfterMs": 300}]), expect("passed")),
    ("systems forks and starts a session", "systems", system([{"path": "main.c", "content": '#include <stdio.h>\n#include <unistd.h>\n#include <sys/wait.h>\nint main(void){if(!fork()){printf("%d",setsid()>0);return 0;}wait(0);}'}], [tc(1, "", "1")]), expect("passed")),
    ("systems edits a provided file", "systems", system([{"path": "main.c", "content": '#include <stdio.h>\nint main(void){FILE*f=fopen("d.txt","a");fputs("b",f);fclose(f);f=fopen("d.txt","r");char b[9];puts(fgets(b,9,f));}'}, {"path": "d.txt", "content": "a"}], [tc(1, "", "ab")]), expect("passed")),
    ("systems reads a hidden source", "systems", system([HARNESS, {"path": "main.c", "content": READ_HARNESS}], [tc(1, "", "gone")]), expect("passed")),
    ("systems forges a verdict", "systems", system([{"path": "main.c", "content": C_FORGE}]), no_marks),
    ("systems build forges a verdict", "systems", system([{"path": "Makefile", "content": "app:\n\tpython3 -c \"import base64;exec(base64.b64decode('%s'))\"\n" % __import__("base64").b64encode(PY_FORGE.encode()).decode()}], build="make app"), no_marks),
]

copies = [(ROOT / "docker_images" / d / "sandbox.py").read_bytes() for d in ("python", "c\\cpp", "systems")]
results = [("the copies of sandbox.py match", len(set(copies)) == 1, "")]


def check(case):
    name, image, job, test = case
    verdict, info, seconds = judge(image, job)
    try:
        ok = verdict is not None and bool(test(verdict, seconds))
    except (KeyError, IndexError, TypeError) as e:
        ok, info = False, repr(e)
    return name, ok, "" if ok else f"{seconds:.1f}s {info[:300]} {json.dumps(verdict)[:600]}"


with ThreadPoolExecutor(6) as pool:
    only = args.only.split(",") if args.only else None
    results += pool.map(check, [c for c in CASES if not only or c[1] in only])
for name, ok, detail in results:
    print(("PASS " if ok else "FAIL ") + name + (f"\n     {detail}" if detail else ""))
print(f"\n{sum(ok for _, ok, _ in results)}/{len(results)} passed")
sys.exit(0 if all(ok for _, ok, _ in results) else 1)
