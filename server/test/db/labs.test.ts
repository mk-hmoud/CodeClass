import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const redis = vi.hoisted(() => ({ isReady: false }));
vi.mock('../../src/config/redis', () => ({ default: redis }));

import pool from '../../src/config/db';
import { createAdmin, createAssignment, createUser } from '../helpers/fixtures';
import { tokenFor, useApi } from '../helpers/api';

/** Assignments that students can only work on in the labs. */
const api = useApi();
const LAB = '203.0.113.7';
const HOME = '198.51.100.9';

const limit = (networks: string[], enforced: boolean) =>
  pool.query(`UPDATE system_settings SET lab_networks = $1, lab_limit_enforced = $2`, [networks, enforced]);
beforeEach(() => limit([LAB], true));
afterAll(() => limit([], false));

const setup = async (labsOnly = true) => {
  const f = await createAssignment();
  await pool.query(`UPDATE assignments SET labs_only = $2 WHERE assignment_id = $1`, [f.assignmentId, labsOnly]);
  const student = tokenFor('student', f.student);
  const answer = { assignmentId: f.assignmentId, code: 'x', language: 'python' };
  /** Statuses of opening, running and submitting. Without Redis, what gets past the check ends as 503. */
  const work = async (from: string, token = student) => [
    (await api('GET', `/api/assignments/${f.assignmentId}`, token, undefined, from)).status,
    (await api('POST', '/api/judge/run', token, { ...answer, testCases: [] }, from)).status,
    (await api('POST', '/api/judge/submit', token, answer, from)).status,
  ];
  return { ...f, student, studentId: f.student.roleId, teacher: tokenFor('instructor', f.instructor), work };
};

describe('a labs-only assignment', () => {
  it('opens, runs and takes submissions in the labs, and nowhere else', async () => {
    const f = await setup();
    expect(await f.work(LAB)).toEqual([200, 503, 503]);
    expect(await f.work(HOME)).toEqual([403, 403, 403]);
    // The visitor's own header does not count: nginx puts the real address last.
    expect(await f.work(`${LAB}, ${HOME}`)).toEqual([403, 403, 403]);
    expect((await api('GET', `/api/assignments/${f.assignmentId}`, f.student, undefined, HOME)).body.message)
      .toBe('This assignment can only be done on the lab computers.');
  });

  it('still shows the class and the grades elsewhere, without the task', async () => {
    const f = await setup();
    await pool.query(`UPDATE problems SET description = 'SECRET-TASK' WHERE problem_id = $1`, [f.problemId]);
    await pool.query(`UPDATE assignments SET description = 'SECRET-TASK' WHERE assignment_id = $1`, [f.assignmentId]);
    const list = await api('GET', `/api/classrooms/${f.classroomId}`, f.student, undefined, HOME);
    expect(list.body.data.assignments).toMatchObject([{ assignmentId: f.assignmentId, title: 'A', labsOnly: true }]);
    expect(list.bytes.toString()).not.toContain('SECRET-TASK');
    expect((await api('GET', `/api/assignments/${f.assignmentId}/my-progress`, f.student, undefined, HOME)).status).toBe(200);
  });

  it('never stops the teacher', async () => {
    const f = await setup();
    for (const path of ['', '/preview']) {
      expect((await api('GET', `/api/assignments/${f.assignmentId}${path}`, f.teacher, undefined, HOME)).status).toBe(200);
    }
  });

  it('refuses nobody while the limit is off, but records where they are', async () => {
    const f = await setup();
    await limit([LAB], false);
    expect(await f.work(HOME)).toEqual([200, 503, 503]);
    const { rows } = await pool.query(`SELECT address FROM lab_visits WHERE student_id = $1`, [f.studentId]);
    expect(rows).toEqual([{ address: HOME }]);
  });

  it('looks missing, not limited, to a student of another class', async () => {
    const f = await setup();
    expect(await f.work(HOME, tokenFor('student', await createUser('student')))).toEqual([404, 404, 404]);
  });
});

it('leaves other assignments alone, and records nothing about them', async () => {
  const f = await setup(false);
  expect(await f.work(HOME)).toEqual([200, 503, 503]);
  expect((await pool.query(`SELECT 1 FROM lab_visits WHERE student_id = $1`, [f.studentId])).rowCount).toBe(0);
});

it('is switched per assignment, when it is made and later', async () => {
  const f = await setup(false);
  const made = await api('POST', '/api/assignments', f.teacher, {
    classroomId: f.classroomId, problemId: f.problemId, title: 'Lab', grading_method: 'Automatic', labs_only: true,
  });
  const path = `/api/assignments/${made.body.data.assignmentId}`;
  const isOn = async () => (await api('GET', path, f.teacher)).body.data.assignment.labsOnly;
  expect(await isOn()).toBe(true);
  const put = (changes: object) => api('PUT', path, f.teacher, { title: 'Lab', description: '', due_date: null, max_submissions: null, ...changes });
  expect((await put({})).status).toBe(200);
  expect(await isOn()).toBe(true);
  expect((await put({ labs_only: 'no' })).status).toBe(400);
  expect((await put({ labs_only: false })).status).toBe(200);
  expect(await isOn()).toBe(false);
  expect((await api('GET', '/api/assignments/lab-limit', f.teacher)).body.data).toEqual({ enforced: true });
});

it('lets the admin set the addresses, and shows where students work', async () => {
  const f = await setup();
  await pool.query(`DELETE FROM lab_visits`);
  await f.work(HOME);
  await f.work(LAB);
  const admin = tokenFor('admin', await createAdmin());
  const save = (body: unknown) => api('PUT', '/api/admin/lab-access', admin, body);
  expect((await save({ networks: [], enforced: true })).body.message).toMatch(/Add the address of a lab first/);
  expect((await save({ networks: ['10.0.0.1'], enforced: false })).status).toBe(400);
  expect((await save({ networks: [` ${LAB} `, LAB, '192.0.2.0/24'], enforced: true })).body.data).toEqual({ networks: [LAB, '192.0.2.0/24'], enforced: true });

  const { data } = (await api('GET', '/api/admin/lab-access', admin, undefined, HOME)).body;
  expect(data).toMatchObject({ networks: [LAB, '192.0.2.0/24'], enforced: true, yourAddress: HOME });
  expect(data.visits.map((v: any) => [v.address, v.students, v.inLabs]).sort()).toEqual([[HOME, 1, false], [LAB, 1, true]]);
});
