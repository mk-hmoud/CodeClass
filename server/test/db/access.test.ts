import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import jwt from 'jsonwebtoken';
import app from '../../src/app';
import pool from '../../src/config/db';
import { getJwtSecret } from '../../src/config/jwt';
import { createSubmission } from '../../src/models/SubmissionModel';
import { createQuizSubmission } from '../../src/models/QuizSubmissionModel';
import { quizJobId, submitVerdictKey } from '../../src/services/grading/Finalizer';
import { fakeRedis } from '../helpers/fakeRedis';
import { AssignmentFixture, createAdmin, createAssignment, createUser, languageId, one } from '../helpers/fixtures';

/** Drives the real app over HTTP: who may call what, and what students get back. */

let server: Server;
let base: string;

beforeAll(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));

type Role = 'student' | 'instructor' | 'admin';
const tokenFor = (role: Role, u: { userId: number; roleId: number }) =>
  jwt.sign(
    { id: u.userId, email: `${role}@test.local`, role, role_id: u.roleId, must_change_password: false },
    getJwtSecret()
  );

const call = async (method: string, path: string, token?: string, body?: unknown) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, text, json: () => JSON.parse(text) };
};

const callers = async (f: AssignmentFixture) => ({
  owner: tokenFor('instructor', f.instructor),
  otherInstructor: tokenFor('instructor', await createUser('instructor')),
  student: tokenFor('student', f.student),
  admin: tokenFor('admin', await createAdmin()),
});

describe('every route needs a login unless listed here', () => {
  const PUBLIC = new Set([
    'POST /api/auth/login',
    'GET /api/auth/validate-token', // checks the token itself
    'GET /api/health',
    'GET /api/language/languages',
    'GET /api/assets/:assetId', // unguessable id; <img> cannot send a token
  ]);

  const mountPath = (layer: any): string =>
    layer.regexp.source.replace('^', '').replace('\\/?(?=\\/|$)', '').replace(/\\\//g, '/');

  const routes: { method: string; path: string }[] = (app as any)._router.stack
    .filter((l: any) => l.name === 'router')
    .flatMap((l: any) =>
      l.handle.stack
        .filter((r: any) => r.route)
        .flatMap((r: any) =>
          Object.keys(r.route.methods).map((m) => ({
            method: m.toUpperCase(),
            path: (mountPath(l) + r.route.path).replace(/\/$/, ''),
          }))
        )
    );

  it('finds the routes', () => {
    const names = routes.map((r) => `${r.method} ${r.path}`);
    expect(names.length).toBeGreaterThan(70);
    expect(names).toContain('DELETE /api/assignments/:assignmentId');
    for (const p of PUBLIC) expect(names).toContain(p);
  });

  it.each(routes.filter((r) => !PUBLIC.has(`${r.method} ${r.path}`)))('$method $path', async ({ method, path }) => {
    const res = await call(method, path.replace(/:\w+/g, '999999'));
    expect(res.status).toBe(401);
  });
});

describe('deleting an assignment', () => {
  const exists = async (id: number) =>
    (await one(`SELECT count(*)::int AS n FROM assignments WHERE assignment_id = $1`, [id])).n === 1;

  it('is refused to anonymous callers, students and other instructors', async () => {
    const f = await createAssignment();
    const c = await callers(f);
    const path = `/api/assignments/${f.assignmentId}`;
    expect((await call('DELETE', path)).status).toBe(401);
    expect((await call('DELETE', path, c.student)).status).toBe(403);
    expect((await call('DELETE', path, c.otherInstructor)).status).toBe(404);
    expect(await exists(f.assignmentId)).toBe(true);
  });

  it.each(['owner', 'admin'] as const)('works for the %s', async (who) => {
    const f = await createAssignment();
    const c = await callers(f);
    expect((await call('DELETE', `/api/assignments/${f.assignmentId}`, c[who])).status).toBe(200);
    expect(await exists(f.assignmentId)).toBe(false);
  });

  it('rejects an id that is not a number, and one that does not exist', async () => {
    const { owner } = await callers(await createAssignment());
    expect((await call('DELETE', '/api/assignments/abc', owner)).status).toBe(400);
    expect((await call('DELETE', '/api/assignments/99999999999', owner)).status).toBe(400);
    expect((await call('DELETE', '/api/assignments/999999', owner)).status).toBe(404);
  });
});

describe('archiving a classroom', () => {
  it('is only for the owner', async () => {
    const f = await createAssignment();
    const c = await callers(f);
    const path = `/api/classrooms/${f.classroomId}/toggle-status`;
    const status = async () =>
      (await one(`SELECT status FROM classrooms WHERE classroom_id = $1`, [f.classroomId])).status;

    expect((await call('POST', path)).status).toBe(401);
    expect((await call('POST', path, c.student)).status).toBe(403);
    expect((await call('POST', path, c.otherInstructor)).status).toBe(404);
    expect(await status()).toBe('active');

    const res = await call('POST', path, c.owner);
    expect(res.status).toBe(200);
    expect(res.json().data).toEqual({ classroomId: f.classroomId, status: 'archived' });
    expect(await status()).toBe('archived');
  });
});

describe('exporting submissions', () => {
  it.each(['csv', 'json', 'xml', 'zip', 'excel', 'pdf'])('%s is only for the owner', async (format) => {
    const f = await createAssignment();
    const c = await callers(f);
    await createSubmission({
      studentId: f.student.roleId, assignmentId: f.assignmentId, problemId: f.problemId,
      language: 'python', code: 'print("classmate code")',
    });
    const path = `/api/export/${f.assignmentId}/${format}`;

    expect((await call('POST', path, undefined, {})).status).toBe(401);
    const asStudent = await call('POST', path, c.student, {});
    expect(asStudent.status).toBe(403);
    expect(asStudent.text).not.toContain('classmate code');
    expect((await call('POST', path, c.otherInstructor, {})).status).toBe(404);
    expect((await call('POST', path, c.owner, {})).status).toBe(200);
    expect((await call('POST', path, c.admin, {})).status).toBe(200);
  });
});

describe('grading by hand', () => {
  const setup = async (gradingMethod: 'Manual' | 'Hybrid' | 'Automatic' = 'Manual') => {
    const f = await createAssignment({ gradingMethod, points: 10 });
    const submissionId = await createSubmission({
      studentId: f.student.roleId, assignmentId: f.assignmentId, problemId: f.problemId,
      language: 'python', code: 'print(1)',
    });
    return { f, submissionId, path: `/api/submissions/${submissionId}/grade`, c: await callers(f) };
  };
  const stored = (id: number) =>
    one(`SELECT manual_score, final_score, feedback, grading_status FROM submissions WHERE submission_id = $1`, [id]);

  it('is refused to anonymous callers, students and other instructors', async () => {
    const { submissionId, path, c } = await setup();
    const body = { manualScore: 10 };
    expect((await call('POST', path, undefined, body)).status).toBe(401);
    expect((await call('POST', path, c.student, body)).status).toBe(403);
    expect((await call('POST', path, c.otherInstructor, body)).status).toBe(404);
    expect((await stored(submissionId)).manual_score).toBeNull();
  });

  it("cannot reach someone else's submission through an id in the body", async () => {
    const mine = await setup();
    const theirs = await setup();
    const res = await call('POST', mine.path, mine.c.owner, { submissionId: theirs.submissionId, manualScore: 3 });
    expect(res.json().data.submissionId).toBe(mine.submissionId);
    expect((await stored(theirs.submissionId)).manual_score).toBeNull();
  });

  it('stores a manual grade, and both sides read it back with the feedback', async () => {
    const { f, submissionId, path, c } = await setup();
    const res = await call('POST', path, c.owner, { manualScore: 7.5, feedback: 'Nice work' });
    expect(res.status).toBe(200);
    expect(res.json().data).toEqual({ submissionId, finalScore: 7.5, gradingStatus: 'graded', feedback: 'Nice work' });
    expect(await stored(submissionId)).toEqual({
      manual_score: '7.50', final_score: '7.50', feedback: 'Nice work', grading_status: 'graded',
    });

    const expected = { finalScore: 7.5, feedback: 'Nice work', gradingStatus: 'graded' };
    const list = await call('GET', `/api/assignments/${f.assignmentId}`, c.owner);
    expect(list.json().data.submissions[0]).toMatchObject(expected);
    const mine = await call('GET', `/api/assignments/${f.assignmentId}/my-submission`, c.student);
    expect(mine.json().data).toMatchObject(expected);
  });

  it('averages with the system score for Hybrid, and hides it all until release', async () => {
    const { f, submissionId, path, c } = await setup('Hybrid');
    const early = await call('POST', path, c.owner, { manualScore: 5 });
    expect(early.status).toBe(400);
    expect(early.json().message).toMatch(/no system score/);

    await pool.query(`UPDATE submissions SET auto_score = 8 WHERE submission_id = $1`, [submissionId]);
    await pool.query(`UPDATE assignments SET grade_release_mode = 'manual' WHERE assignment_id = $1`, [f.assignmentId]);
    const res = await call('POST', path, c.owner, { manualScore: 5, feedback: 'SECRET_NOTE' });
    expect(res.json().data.finalScore).toBe(6.5);

    const mine = await call('GET', `/api/assignments/${f.assignmentId}/my-submission`, c.student);
    expect(mine.text).not.toContain('SECRET_NOTE');
    expect(mine.json().data.finalScore).toBeNull();

    // The instructor's page offers the release from these two fields.
    const page = async () => (await call('GET', `/api/assignments/${f.assignmentId}`, c.owner)).json().data.assignment;
    expect(await page()).toMatchObject({ grade_release_mode: 'manual' });
    expect((await page()).grades_released_at).toBeUndefined();
    expect((await call('POST', `/api/assignments/${f.assignmentId}/release-grades`, c.owner)).status).toBe(200);
    expect((await page()).grades_released_at).toEqual(expect.any(String));
    const released = await call('GET', `/api/assignments/${f.assignmentId}/my-submission`, c.student);
    expect(released.json().data).toMatchObject({ finalScore: 6.5, feedback: 'SECRET_NOTE' });
  });

  it('explains a refused grade', async () => {
    const { submissionId, path, c } = await setup();
    for (const manualScore of [-1, 11]) {
      const res = await call('POST', path, c.owner, { manualScore });
      expect(res.status).toBe(400);
      expect(res.json().message).toBe('Manual score must be between 0 and 10');
    }
    expect((await call('POST', path, c.owner, { manualScore: '7' })).status).toBe(400);
    expect((await call('POST', path, c.owner, { manualScore: 7, feedback: { a: 1 } })).status).toBe(400);
    expect((await stored(submissionId)).grading_status).toBe('pending');

    const auto = await setup('Automatic');
    expect((await call('POST', auto.path, auto.c.owner, { manualScore: 5 })).status).toBe(400);
  });
});

it('names and writes the dates of an assignment the same way on every page', async () => {
  const f = await createAssignment();
  const student = tokenFor('student', f.student);
  const instructor = tokenFor('instructor', f.instructor);
  const { due_date, publish_date } = await one(`SELECT due_date, publish_date FROM assignments WHERE assignment_id = $1`, [f.assignmentId]);
  const dates = { dueDate: due_date.toISOString(), publishDate: publish_date.toISOString() };
  for (const token of [student, instructor]) {
    expect((await call('GET', `/api/assignments/${f.assignmentId}`, token)).json().data.assignment).toMatchObject(dates);
    expect((await call('GET', `/api/classrooms/${f.classroomId}`, token)).json().data.assignments[0]).toMatchObject(dates);
  }
  expect((await call('GET', '/api/assignments/upcoming-deadlines?hours=48', student)).json().data[0].dueDate).toBe(dates.dueDate);
});

describe('private tests never reach a student', () => {
  // The default fixture has public tests in0/out0 and in1/out1. The private one
  // gets values that cannot appear anywhere by accident.
  const setup = async () => {
    const f = await createAssignment();
    const [pub1, pub2, priv] = f.testCaseIds;
    await pool.query(
      `UPDATE problem_test_cases SET input = 'HIDDEN_IN', expected_output = 'HIDDEN_OUT' WHERE test_case_id = $1`,
      [priv]
    );
    const result = (id: number, isPublic: boolean, status: string, input: string, expected: string, actual: string) => ({
      testCaseId: id, isPublic, status, input: [input], expectedOutput: expected, actual, executionTime: 5,
      error: status === 'passed' ? null : `Expected: '${expected}', Got: '${actual}'`,
    });
    const verdict = JSON.stringify({
      status: 'completed',
      testResults: [
        result(pub1, true, 'passed', 'in0', 'out0', 'out0'),
        result(pub2, true, 'failed', 'in1', 'out1', 'nope'),
        // "compile" in the output makes the stored verdict look like a compile
        // error, which copies this test's message into the top-level error.
        result(priv, false, 'failed', 'HIDDEN_IN', 'HIDDEN_OUT', 'compile'),
      ],
    });
    return { f, pub1, pub2, priv, verdict, student: tokenFor('student', f.student) };
  };

  const expectNothingHidden = (text: string) => {
    expect(text).not.toContain('HIDDEN_IN');
    expect(text).not.toContain('HIDDEN_OUT');
  };

  it('in the classroom view', async () => {
    const { f, pub1, pub2, student } = await setup();
    const res = await call('GET', `/api/classrooms/${f.classroomId}`, student);
    expect(res.status).toBe(200);
    expectNothingHidden(res.text);
    const ids = res.json().data.assignments[0].problem.testCases.map((t: any) => t.testCaseId);
    expect(ids.sort()).toEqual([pub1, pub2].sort());
  });

  it('in the assignment view', async () => {
    const { f, student } = await setup();
    const res = await call('GET', `/api/assignments/${f.assignmentId}`, student);
    expect(res.status).toBe(200);
    expectNothingHidden(res.text);
  });

  it('in the submit status or the stored submission, while grading still counts them', async () => {
    const { f, pub1, pub2, verdict, student } = await setup();
    const submissionId = await createSubmission({
      studentId: f.student.roleId, assignmentId: f.assignmentId, problemId: f.problemId,
      language: 'python', code: 'print(1)',
    });
    await fakeRedis.set(submitVerdictKey(submissionId), verdict);

    const status = await call('GET', `/api/judge/status/submit/${submissionId}`, student);
    expect(status.status).toBe(200);
    expectNothingHidden(status.text);
    expect(status.json().data.testResults.map((t: any) => t.testCaseId)).toEqual([pub1, pub2]);
    expect(status.json().data.metrics).toMatchObject({
      passedTests: 1, totalTests: 3, privatePassedTests: 0, privateTestsTotal: 1,
    });

    const mine = await call('GET', `/api/assignments/${f.assignmentId}/my-submission`, student);
    expect(mine.status).toBe(200);
    expectNothingHidden(mine.text);
    expect(mine.json().data.verdict.testResults).toHaveLength(2);

    // All three results are stored, and the score is 40% x 1/2 + 60% x 0/1 of 10.
    const stored = await one(`SELECT count(*)::int AS n FROM submission_results WHERE submission_id = $1`, [submissionId]);
    expect(stored.n).toBe(3);
    const graded = await one(`SELECT auto_score FROM submissions WHERE submission_id = $1`, [submissionId]);
    expect(Number(graded.auto_score)).toBe(2);
  });

  it('but the instructor still sees them', async () => {
    const { f, verdict, student } = await setup();
    const submissionId = await createSubmission({
      studentId: f.student.roleId, assignmentId: f.assignmentId, problemId: f.problemId,
      language: 'python', code: 'print(1)',
    });
    await fakeRedis.set(submitVerdictKey(submissionId), verdict);
    await call('GET', `/api/judge/status/submit/${submissionId}`, student);

    const res = await call('GET', `/api/assignments/${f.assignmentId}`, tokenFor('instructor', f.instructor));
    expect(res.json().data.submissions[0].verdict.testResults).toHaveLength(3);
    expect(res.text).toContain('HIDDEN_OUT');
  });

  it('in the quiz submit status', async () => {
    const { f, verdict, student } = await setup();
    const quiz = await one(
      `INSERT INTO quizzes (classroom_id, instructor_id, title, is_published) VALUES ($1, $2, 'Q', true) RETURNING quiz_id`,
      [f.classroomId, f.instructor.roleId]
    );
    const qp = await one(
      `INSERT INTO quiz_problems (quiz_id, problem_id, points, problem_order) VALUES ($1, $2, 10, 1) RETURNING quiz_problem_id`,
      [quiz.quiz_id, f.problemId]
    );
    const session = await one(
      `INSERT INTO quiz_sessions (quiz_id, student_id) VALUES ($1, $2) RETURNING session_id`,
      [quiz.quiz_id, f.student.roleId]
    );
    const id = await createQuizSubmission(session.session_id, qp.quiz_problem_id, await languageId('python'), 'print(1)');
    await fakeRedis.set(submitVerdictKey(quizJobId(id)), verdict);

    const res = await call('GET', `/api/quizzes/submissions/${id}/status`, student);
    expect(res.status).toBe(200);
    expectNothingHidden(res.text);
    expect(res.json().data.metrics).toMatchObject({ passedTests: 1, totalTests: 3 });
  });
});
