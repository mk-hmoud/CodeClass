import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import app from '../../src/app';
import pool from '../../src/config/db';
import { getJwtSecret } from '../../src/config/jwt';
import { csvSafe } from '../../src/services/export/formats';
import { areValidStudentFiles } from '../../src/services/systems/runnerJob';
import { fakeRedis } from '../helpers/fakeRedis';
import { createAdmin, createAssignment, createUser, one } from '../helpers/fixtures';

/** Classes are closed to outsiders, and accounts and sessions to everyone else. */

let server: Server;
let base: string;
beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

type Account = { userId: number; roleId: number };
const tokenFor = (role: 'student' | 'instructor' | 'admin', u: Account, extra: object = {}) =>
  jwt.sign({ id: u.userId, email: `${role}@test.local`, role, role_id: u.roleId, ...extra }, getJwtSecret());

const call = async (method: string, path: string, token?: string, body?: unknown) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, text, headers: res.headers, json: () => JSON.parse(text) };
};

const setup = async () => {
  const mine = await createAssignment();
  return {
    mine,
    owner: tokenFor('instructor', mine.instructor),
    student: tokenFor('student', mine.student),
    otherInstructor: tokenFor('instructor', await createUser('instructor')),
    outsider: tokenFor('student', await createUser('student')),
    admin: tokenFor('admin', await createAdmin()),
  };
};

describe('another instructor', () => {
  it('cannot read a class, an assignment or a problem, but the owner can', async () => {
    const { mine, owner, otherInstructor } = await setup();
    for (const path of [
      `/api/classrooms/${mine.classroomId}`,
      `/api/assignments/${mine.assignmentId}`,
      `/api/problems/${mine.problemId}`,
      `/api/quizzes/classroom/${mine.classroomId}`,
    ]) {
      expect((await call('GET', path, otherInstructor)).status, path).toBe(404);
      expect((await call('GET', path, owner)).status, path).toBe(200);
    }
  });

  it('cannot edit or delete a problem', async () => {
    const { mine, owner, otherInstructor } = await setup();
    const path = `/api/problems/${mine.problemId}`;
    expect((await call('PUT', path, otherInstructor, { title: 'Hacked', description: 'x' })).status).toBe(404);
    expect((await call('DELETE', path, otherInstructor)).status).toBe(404);
    expect((await one(`SELECT title FROM problems WHERE problem_id = $1`, [mine.problemId])).title).toBe('P');
    expect((await call('PUT', path, owner, { title: 'Better', description: 'x' })).status).toBe(200);
    await pool.query(`DELETE FROM assignments WHERE assignment_id = $1`, [mine.assignmentId]);
    expect((await call('DELETE', path, owner)).status).toBe(200);
  });

  it("cannot create an assignment from someone else's class, problem, library, group or test case", async () => {
    const a = await createAssignment();
    const b = await createAssignment();
    const token = tokenFor('instructor', a.instructor);
    const lib = await one(`INSERT INTO libraries (instructor_id, name) VALUES ($1, 'L') RETURNING library_id AS id`, [b.instructor.roleId]);
    const group = await one(`INSERT INTO lab_groups (classroom_id, name) VALUES ($1, 'G') RETURNING group_id AS id`, [b.classroomId]);
    const ok = { classroomId: a.classroomId, title: 'T', description: 'd', grading_method: 'Automatic', problems: [{ problemId: a.problemId }] };
    const create = async (over: object) => (await call('POST', '/api/assignments', token, { ...ok, ...over })).status;

    expect(await create({ classroomId: b.classroomId })).toBe(404);
    expect(await create({ problems: [{ problemId: a.problemId }, { problemId: b.problemId }] })).toBe(404);
    expect(await create({ problems: [{ problemId: a.problemId, libraryIds: [lib.id] }] })).toBe(404);
    expect(await create({ groupId: group.id })).toBe(404);
    expect(await create({ testCaseOverrides: [{ testCaseId: b.testCaseIds[0] }] })).toBe(404);
    expect(await create({ problems: undefined, problemId: b.problemId })).toBe(404);
    expect(await create({})).toBe(201);
  });

  it("cannot create a quiz in someone else's class or from their problems", async () => {
    const a = await createAssignment();
    const b = await createAssignment();
    const token = tokenFor('instructor', a.instructor);
    const quiz = (classroomId: number, problemId: number) => ({
      title: 'Q', description: '', classroomId, shuffleProblems: false, problems: [{ problemId, points: 1, problemOrder: 1 }],
    });
    expect((await call('POST', '/api/quizzes', token, quiz(b.classroomId, a.problemId))).status).toBe(404);
    expect((await call('POST', '/api/quizzes', token, quiz(a.classroomId, b.problemId))).status).toBe(404);
    expect((await call('POST', '/api/quizzes', token, quiz(a.classroomId, a.problemId))).status).toBe(201);
  });

  it("cannot read another class's submissions through their own attendance session", async () => {
    const a = await createAssignment();
    const b = await createAssignment();
    const session = await one(
      `INSERT INTO lab_sessions (classroom_id, session_date) VALUES ($1, now()) RETURNING session_id AS id`, [a.classroomId]);
    const token = tokenFor('instructor', a.instructor);
    expect((await call('GET', `/api/attendance/report/${b.assignmentId}?sessionId=${session.id}`, token)).status).toBe(404);
    expect((await call('GET', `/api/attendance/report/${a.assignmentId}?sessionId=${session.id}`, token)).status).toBe(200);
  });
});

describe('a student outside the class', () => {
  const addQuiz = async (f: { classroomId: number; instructor: Account }, published: boolean) =>
    (await one(
      `INSERT INTO quizzes (classroom_id, instructor_id, title, is_published) VALUES ($1, $2, 'Q', $3) RETURNING quiz_id AS id`,
      [f.classroomId, f.instructor.roleId, published]
    )).id as number;

  it('cannot open the class or its quizzes, and nobody sees an unpublished one', async () => {
    const { mine, student, outsider, owner } = await setup();
    const open = await addQuiz(mine, true);
    const draft = await addQuiz(mine, false);

    expect((await call('GET', `/api/classrooms/${mine.classroomId}`, outsider)).status).toBe(404);
    expect((await call('GET', `/api/classrooms/${mine.classroomId}`, student)).status).toBe(200);
    expect((await call('GET', `/api/quizzes/classroom/${mine.classroomId}`, outsider)).status).toBe(404);

    const ids = async (t: string) =>
      (await call('GET', `/api/quizzes/classroom/${mine.classroomId}`, t)).json().data.map((q: any) => q.quizId).sort();
    expect(await ids(student)).toEqual([open]);
    expect(await ids(owner)).toEqual([open, draft].sort());

    // The questions come from starting a session, never from the quiz itself.
    expect((await call('GET', `/api/quizzes/${draft}`, student)).status).toBe(403);
    expect((await call('GET', `/api/quizzes/${open}`, student)).status).toBe(403);
    expect((await call('GET', `/api/quizzes/${draft}`, owner)).status).toBe(200);
  });

  it('cannot start a quiz', async () => {
    const { mine, student, outsider } = await setup();
    const quiz = await addQuiz(mine, true);
    expect((await call('POST', `/api/quizzes/${quiz}/sessions`, outsider)).status).toBe(404);
    expect((await one(`SELECT count(*)::int AS n FROM quiz_sessions WHERE quiz_id = $1`, [quiz])).n).toBe(0);
    expect((await call('POST', `/api/quizzes/${quiz}/sessions`, student)).status).toBe(200);
  });
});

describe('re-issuing a student password', () => {
  it('works only for accounts the instructor created, not ones they merely enrolled', async () => {
    const a = await createAssignment();
    const b = await createAssignment();
    const number = `7${Date.now()}`;
    const students = [{ first_name: 'New', last_name: 'Student', student_number: number }];
    const email = `${number}@eul.edu.tr`;
    const [creator, thief] = [tokenFor('instructor', a.instructor), tokenFor('instructor', b.instructor)];

    const created = await call('POST', `/api/classrooms/${a.classroomId}/students/import`, creator, { students });
    expect(created.json().data.createdCount).toBe(1);
    const enrolled = await call('POST', `/api/classrooms/${b.classroomId}/students/import`, thief, { students });
    expect(enrolled.json().data).toMatchObject({ createdCount: 0, newlyEnrolled: 1 });

    const hash = async () => (await one(`SELECT password_hash FROM users WHERE email = $1`, [email])).password_hash;
    const before = await hash();
    const refused = await call('POST', `/api/classrooms/${b.classroomId}/students/reset-password`, thief, { email });
    expect(refused.status).toBe(403);
    expect(refused.json().message).toMatch(/ask an admin/);
    expect(await hash()).toBe(before);

    expect((await call('POST', `/api/classrooms/${a.classroomId}/students/reset-password`, creator, { email })).status).toBe(200);
    expect(await hash()).not.toBe(before);
  });
});

describe('sessions', () => {
  const PASSWORD = 'Old-passw0rd!';
  const account = async () => {
    const f = await createAssignment();
    const email = `login-${f.student.userId}@test.local`;
    await pool.query(`UPDATE users SET email = $1, password_hash = $2 WHERE user_id = $3`, [
      email, await bcrypt.hash(PASSWORD, 4), f.student.userId,
    ]);
    const login = async (password: string) => call('POST', '/api/auth/login', undefined, { email, password });
    const works = async (token: string) => (await call('GET', '/api/classrooms/classrooms', token)).status;
    return { f, email, login, works, token: (await login(PASSWORD)).json().data.token as string };
  };

  it('end when an admin changes the password, which the holder must then replace', async () => {
    const { f, login, works, token } = await account();
    const admin = tokenFor('admin', await createAdmin());
    expect(await works(token)).toBe(200);
    const set = (newPassword: string) => call('PUT', `/api/admin/users/${f.student.userId}/password`, admin, { newPassword });
    expect((await set('short')).status).toBe(400);
    expect(await works(token)).toBe(200);
    expect((await set('New-passw0rd!')).status).toBe(200);
    expect(await works(token)).toBe(401);
    expect((await call('GET', '/api/auth/validate-token', token)).status).toBe(401);

    const again = await login('New-passw0rd!');
    expect(again.json().data.user.mustChangePassword).toBe(true);
    expect(await works(again.json().data.token)).toBe(403);
  });

  it('end elsewhere when the holder changes it, while the new token works', async () => {
    const { email, works, token } = await account();
    const res = await call('POST', '/api/auth/change-password', token, { currentPassword: PASSWORD, newPassword: 'New-passw0rd!' });
    expect(res.status, email).toBe(200);
    expect(await works(token)).toBe(401);
    expect(await works(res.json().data.token)).toBe(200);
  });

  it('end when the account is deleted', async () => {
    const { f, works, token } = await account();
    await pool.query(`DELETE FROM users WHERE user_id = $1`, [f.student.userId]);
    expect(await works(token)).toBe(401);
  });

  it('survive from before the version claim existed, until the password changes', async () => {
    const { f, works } = await account();
    const old = tokenFor('student', f.student);
    expect(await works(old)).toBe(200);
    await pool.query(`UPDATE users SET token_version = 1 WHERE user_id = $1`, [f.student.userId]);
    expect(await works(old)).toBe(401);
  });

  it('refuses a login body that is not text', async () => {
    expect((await call('POST', '/api/auth/login', undefined, { email: { a: 1 }, password: 'x' })).status).toBe(400);
  });
});

describe('submitted file names', () => {
  it.each(['./harness.c', 'a/../harness.c', '../x.c', '/etc/passwd', 'a//b.c', '', 'a\\b.c', 'a\0b', '.', 'dir/'])('refuses %j', (path) => {
    expect(areValidStudentFiles([{ path, content: '' }])).toBe(false);
  });
  it.each(['main.c', 'src/util.c', '.clang-format', 'a..b.c'])('accepts %j', (path) => {
    expect(areValidStudentFiles([{ path, content: '' }])).toBe(true);
  });
  it('are refused by Submit before an attempt is recorded', async () => {
    const { mine, student } = await setup();
    const res = await call('POST', '/api/judge/submit', student, {
      assignmentId: mine.assignmentId, language: 'c', files: [{ path: './harness.c', content: 'x' }],
    });
    expect(res.status).toBe(400);
    expect((await one(`SELECT count(*)::int AS n FROM submissions WHERE assignment_id = $1`, [mine.assignmentId])).n).toBe(0);
  });
});

describe('small hardening', () => {
  it('serves uploaded images so that they cannot run scripts', async () => {
    const { owner } = await setup();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    const up = await call('POST', '/api/assets', owner, { dataUrl: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` });
    const got = await call('GET', up.json().data.url);
    expect(got.headers.get('content-security-policy')).toContain('sandbox');
    expect(got.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(got.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('keeps spreadsheet formulas in exports as text', () => {
    expect(csvSafe('=HYPERLINK("http://x")')).toBe(`'=HYPERLINK("http://x")`);
    expect(csvSafe('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvSafe('-5')).toBe('-5');
    expect(csvSafe(-5)).toBe(-5);
    expect(csvSafe('print(1)')).toBe('print(1)');
  });

  it('limits how many test cases one Run may carry', async () => {
    const { student } = await setup();
    const run = (n: number) => call('POST', '/api/judge/run', student, {
      code: 'x', language: 'python', testCases: Array(n).fill({ input: '', expectedOutput: '' }),
    });
    expect((await run(51)).status).toBe(400);
    expect((await run(50)).status).toBe(202);
  });

  it('limits how many runs one student has in progress, and frees them when done', async () => {
    const { student, outsider } = await setup();
    const run = (token: string) => call('POST', '/api/judge/run', token, {
      code: 'x', language: 'python', testCases: [{ input: '', expectedOutput: '' }],
    });
    const first = await run(student);
    for (let i = 0; i < 2; i++) expect((await run(student)).status).toBe(202);
    const refused = await run(student);
    expect(refused.status).toBe(429);
    expect(refused.json().message).toMatch(/in progress/);
    expect((await run(outsider)).status).toBe(202);
    await fakeRedis.set(`judge:run:verdict:${first.json().data.jobId}`, '{}');
    expect((await run(student)).status).toBe(202);
  });

  it('slows down guessing class codes', async () => {
    const { student } = await setup();
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await call('POST', '/api/classrooms/join', student, { code: `NOPE${i}` })).status);
    expect(codes.slice(0, 10)).toEqual(Array(10).fill(400));
    expect(codes[10]).toBe(429);
  });
});
