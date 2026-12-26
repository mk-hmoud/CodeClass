import { describe, it, expect } from 'vitest';
import pool from '../../src/config/db';
import { createAdmin, createAssignment, createFullClass, createUser, languageId } from '../helpers/fixtures';
import { tokenFor, useApi } from '../helpers/api';

/** Running a class: groups, attendance, the dashboards and the instructor's libraries. */

const api = useApi();

const enroll = async (classroomId: number) => {
  const student = await createUser('student');
  await pool.query('INSERT INTO classroom_enrollments (classroom_id, student_id) VALUES ($1, $2)', [classroomId, student.roleId]);
  return student;
};

describe('lab groups', () => {
  it('can be made, renamed, filled and deleted', async () => {
    const fx = await createAssignment();
    const token = tokenFor('instructor', fx.instructor);
    const list = async () => (await api('GET', `/api/groups?classroomId=${fx.classroomId}`, token)).body.data;

    const made = await api('POST', '/api/groups', token, { classroomId: fx.classroomId, name: 'Lab 1', dayOfWeek: 2, startTime: '09:00', endTime: '10:30' });
    expect(made.status).toBe(201);
    const { groupId } = made.body.data;
    expect(await list()).toMatchObject([{ groupId, name: 'Lab 1', dayOfWeek: 2, startTime: '09:00:00', endTime: '10:30:00', roster: [] }]);

    expect((await api('PUT', `/api/groups/${groupId}`, token, { name: 'Lab A' })).status).toBe(200);
    expect((await api('PUT', `/api/groups/${groupId}/roster`, token, { studentIds: [fx.student.roleId] })).status).toBe(200);
    expect(await list()).toMatchObject([{ name: 'Lab A', dayOfWeek: null, roster: [fx.student.roleId] }]);

    expect((await api('DELETE', `/api/groups/${groupId}`, token)).status).toBe(200);
    expect(await list()).toEqual([]);
  });

  it('are built from an imported roster, moving students who change group', async () => {
    const fx = await createAssignment();
    const second = await enroll(fx.classroomId);
    const token = tokenFor('instructor', fx.instructor);
    const send = (buckets: unknown) => api('POST', '/api/groups/import-rosters', token, { classroomId: fx.classroomId, buckets });
    const rosters = async () =>
      Object.fromEntries((await api('GET', `/api/groups?classroomId=${fx.classroomId}`, token)).body.data.map((g: any) => [g.name, g.roster]));

    const first = await send([{ groupNumber: 1, studentIds: [fx.student.roleId, second.roleId] }]);
    expect(first.body.data).toEqual({ created: ['Group-1'], assignments: [{ name: 'Group-1', count: 2 }] });

    expect((await send([{ groupNumber: 'x', studentIds: [] }])).status).toBe(400);

    const next = await send([{ groupNumber: 1, studentIds: [fx.student.roleId] }, { groupNumber: 2, studentIds: [second.roleId] }]);
    expect(next.body.data.created).toEqual(['Group-2']);
    expect(await rosters()).toEqual({ 'Group-1': [fx.student.roleId], 'Group-2': [second.roleId] });

    expect((await send([{ groupNumber: -1, studentIds: [] }])).status).toBe(400);
  });
});

describe('attendance', () => {
  it('keeps one session per day and reports it next to the submissions', async () => {
    const fx = await createFullClass();
    const second = await enroll(fx.classroomId);
    const token = tokenFor('instructor', fx.instructor);
    const open = () => api('POST', '/api/attendance/sessions', token, { classroomId: fx.classroomId, sessionDate: '2026-02-03' });

    const { sessionId, roster } = (await open()).body.data;
    expect(roster.map((r: any) => [r.studentId, r.status]).sort()).toEqual([[fx.student.roleId, null], [second.roleId, null]].sort());

    const records = [{ studentId: fx.student.roleId, status: 'present' }, { studentId: second.roleId, status: 'absent' }];
    expect((await api('PUT', `/api/attendance/sessions/${sessionId}`, token, { records })).status).toBe(200);
    expect((await api('PUT', `/api/attendance/sessions/${sessionId}`, token, { records: [{ studentId: second.roleId, status: 'present' }] })).status).toBe(200);

    const again = (await open()).body.data;
    expect(again.sessionId).toBe(sessionId);
    expect(again.roster.find((r: any) => r.studentId === fx.student.roleId).status).toBe('present');
    expect(again.roster.find((r: any) => r.studentId === second.roleId).status).toBe('present');

    const sessions = (await api('GET', `/api/attendance/classrooms/${fx.classroomId}/sessions`, token)).body.data;
    expect(sessions.map((s: any) => s.sessionId)).toEqual([sessionId, fx.labSessionId]);
    const ofGroup = (await api('GET', `/api/attendance/classrooms/${fx.classroomId}/sessions?groupId=${fx.groupId}`, token)).body.data;
    expect(ofGroup.map((s: any) => s.sessionId)).toEqual([fx.labSessionId]);

    const report = await api('GET', `/api/attendance/report/${fx.assignmentId}?sessionId=${sessionId}`, token);
    expect(report.body.data).toMatchObject([{ submissionId: fx.submissionId, studentId: fx.student.roleId, attendanceStatus: 'present' }]);
  });
});

describe('students and groups of another class', () => {
  const setup = async () => {
    const fx = await createFullClass();
    const other = await createFullClass();
    return { fx, other, token: tokenFor('instructor', fx.instructor), outsider: other.student.roleId };
  };
  const refusal = 'Some of these students are not in this class. Reload the page and try again.';

  it('cannot be put in a lab group', async () => {
    const { fx, token, outsider } = await setup();
    const roster = async () => (await api('GET', `/api/groups?classroomId=${fx.classroomId}`, token)).body.data.map((g: any) => g.roster);
    await api('PUT', `/api/groups/${fx.groupId}/roster`, token, { studentIds: [fx.student.roleId] });
    for (const res of [
      await api('PUT', `/api/groups/${fx.groupId}/roster`, token, { studentIds: [fx.student.roleId, outsider] }),
      await api('POST', '/api/groups/import-rosters', token, { classroomId: fx.classroomId, buckets: [{ groupNumber: 1, studentIds: [] }, { groupNumber: 2, studentIds: [outsider] }] }),
    ]) {
      expect([res.status, res.body.message]).toEqual([400, refusal]);
    }
    expect(await roster()).toEqual([[fx.student.roleId]]);
  });

  it('cannot be marked present', async () => {
    const { fx, token, outsider } = await setup();
    const records = [fx.student.roleId, outsider].map((studentId) => ({ studentId, status: 'present' }));
    const res = await api('PUT', `/api/attendance/sessions/${fx.labSessionId}`, token, { records });
    expect([res.status, res.body.message]).toEqual([400, refusal]);
    expect((await pool.query('SELECT 1 FROM lab_attendance WHERE session_id = $1', [fx.labSessionId])).rows).toEqual([]);
  });

  it('are not shown by an attendance session', async () => {
    const { fx, other, token } = await setup();
    const res = await api('POST', '/api/attendance/sessions', token, { classroomId: fx.classroomId, groupId: other.groupId, sessionDate: '2026-02-03' });
    expect([res.status, res.body.message]).toEqual([404, 'Group not found']);
  });
});

it('opening the same attendance day several times at once makes one session', async () => {
  const fx = await createFullClass();
  const token = tokenFor('instructor', fx.instructor);
  for (const groupId of [null, fx.groupId]) {
    const opened = await Promise.all(
      Array.from({ length: 8 }, () => api('POST', '/api/attendance/sessions', token, { classroomId: fx.classroomId, groupId, sessionDate: '2026-02-04' }))
    );
    expect(opened.map((r) => r.status)).toEqual(Array(8).fill(200));
    expect(new Set(opened.map((r) => r.body.data.sessionId)).size).toBe(1);
  }
});

it('remaining attempts are only told to a student who can open the assignment', async () => {
  const fx = await createAssignment({ maxSubmissions: 3 });
  const path = `/api/assignments/${fx.assignmentId}/remaining-attempts`;
  expect((await api('GET', path, tokenFor('student', fx.student))).body.data).toEqual({ remainingAttempts: 3 });
  const res = await api('GET', path, tokenFor('student', await createUser('student')));
  expect([res.status, res.body.message]).toEqual([404, 'Assignment not found']);
});

describe('dashboards', () => {
  it('list a class with its counts, for the instructor and the student', async () => {
    const fx = await createFullClass();
    await enroll(fx.classroomId);
    const instructor = tokenFor('instructor', fx.instructor);
    const student = tokenFor('student', fx.student);
    const mine = (await api('GET', '/api/classrooms/classrooms', instructor)).body.data;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ id: fx.classroomId, name: 'Test' });
    const page = (await api('GET', `/api/classrooms/${fx.classroomId}`, instructor)).body.data;
    expect([page.students.length, page.assignments.length]).toEqual([2, 1]);
    const theirs = (await api('GET', '/api/classrooms/classrooms', student)).body.data;
    expect(theirs).toMatchObject([{ id: fx.classroomId, name: 'Test' }]);
    expect({ mine: Object.keys(mine[0]).sort(), page: Object.keys(page).sort(), theirs: Object.keys(theirs[0]).sort(), assignment: Object.keys(page.assignments[0]).sort() }).toMatchSnapshot();
  });

  it('count every account and class for the admin', async () => {
    await createFullClass();
    const token = tokenFor('admin', await createAdmin());
    const count = async (sql: string) => Number((await pool.query(sql)).rows[0].count);
    const classrooms = await count('SELECT count(*) FROM classrooms');
    expect((await api('GET', '/api/admin/analytics', token)).body.data).toEqual({
      totalUsers: await count('SELECT count(*) FROM users'),
      totalClassrooms: classrooms,
      activeClassrooms: await count(`SELECT count(*) FROM classrooms WHERE status = 'active'`),
      totalSubmissions: await count('SELECT count(*) FROM submissions'),
    });
    expect((await api('GET', '/api/admin/classrooms', token)).body.data).toHaveLength(classrooms);
  });
});

it('a student can be taken out of a class, and their work is there again when they come back', async () => {
  const fx = await createFullClass();
  const instructor = tokenFor('instructor', fx.instructor);
  await pool.query(`INSERT INTO lab_group_enrollments (group_id, classroom_id, student_id) VALUES ($1, $2, $3)`, [fx.groupId, fx.classroomId, fx.student.roleId]);
  const path = `/api/classrooms/${fx.classroomId}/students/${fx.student.roleId}`;
  const submissions = async () => (await api('GET', `/api/assignments/${fx.assignmentId}`, instructor)).body.data.submissions.length;

  expect((await api('DELETE', path, tokenFor('instructor', await createUser('instructor')))).status).toBe(404);
  expect((await api('DELETE', path, instructor)).status).toBe(200);
  expect((await api('GET', `/api/classrooms/${fx.classroomId}`, tokenFor('student', fx.student))).status).not.toBe(200);
  expect((await pool.query(`SELECT 1 FROM lab_group_enrollments WHERE student_id = $1`, [fx.student.roleId])).rowCount).toBe(0);
  expect(await submissions()).toBe(1);
  expect((await api('DELETE', path, instructor)).status).toBe(404);
});

it('a class says how many submissions wait for a grade', async () => {
  const fx = await createFullClass();
  const instructor = tokenFor('instructor', fx.instructor);
  const counts = async () => [
    (await api('GET', '/api/classrooms/classrooms', instructor)).body.data[0].toGrade,
    (await api('GET', `/api/classrooms/${fx.classroomId}`, instructor)).body.data.assignments[0].toGrade,
  ];
  expect(await counts()).toEqual([0, 0]); // Graded automatically.
  await pool.query(`UPDATE assignments SET grading_method = 'Manual' WHERE assignment_id = $1`, [fx.assignmentId]);
  expect(await counts()).toEqual([1, 1]);
  await pool.query(`UPDATE submissions SET grading_status = 'graded' WHERE submission_id = $1`, [fx.submissionId]);
  expect(await counts()).toEqual([0, 0]);
});

it('a class can be made, archived and deleted', async () => {
  const instructor = await createUser('instructor');
  const token = tokenFor('instructor', instructor);
  const made = await api('POST', '/api/classrooms', token, { name: 'New class' });
  expect(made.status).toBe(201);
  const { id } = made.body.data;
  const { code } = (await api('GET', `/api/classrooms/${id}`, token)).body.data;
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  expect((await api('POST', `/api/classrooms/${id}/toggle-status`, token)).body.data).toEqual({ classroomId: id, status: 'archived' });
  expect((await api('POST', `/api/classrooms/${id}/toggle-status`, token)).body.data).toEqual({ classroomId: id, status: 'active' });
  expect((await api('DELETE', `/api/classrooms/${id}`, token)).status).toBe(200);
  expect((await api('GET', `/api/classrooms/${id}`, token)).status).toBe(404);
});

describe('libraries and collections', () => {
  it('code libraries keep one file per language', async () => {
    const token = tokenFor('instructor', await createUser('instructor'));
    const python = await languageId('python');
    const made = await api('POST', '/api/libraries', token, { name: 'Lib', description: 'd', files: [{ languageId: python, content: 'a = 1' }] });
    expect(made.status).toBe(201);
    const path = `/api/libraries/${made.body.data.libraryId}`;
    expect((await api('GET', path, token)).body.data).toMatchObject({ name: 'Lib', files: [{ languageId: python, content: 'a = 1' }] });
    expect((await api('PUT', path, token, { name: 'Lib 2', files: [{ languageId: python, content: 'a = 2' }] })).status).toBe(200);
    expect((await api('GET', '/api/libraries', token)).body.data).toMatchObject([{ name: 'Lib 2' }]);
    expect((await api('GET', path, token)).body.data.files).toMatchObject([{ content: 'a = 2' }]);
    expect((await api('DELETE', path, token)).status).toBe(200);
    expect((await api('GET', path, token)).status).toBe(404);
  });

  it('schema libraries can be made, changed and deleted', async () => {
    const token = tokenFor('instructor', await createUser('instructor'));
    const made = await api('POST', '/api/schema-libraries', token, { name: 'S', setupSql: 'CREATE TABLE t(a int);' });
    expect(made.status).toBe(201);
    const path = `/api/schema-libraries/${made.body.data.schemaLibraryId}`;
    expect((await api('PUT', path, token, { name: 'S2', setupSql: 'SELECT 1;' })).body.data).toMatchObject({ name: 'S2', setupSql: 'SELECT 1;' });
    expect((await api('GET', '/api/schema-libraries', token)).body.data).toMatchObject([{ name: 'S2' }]);
    expect((await api('DELETE', path, token)).status).toBe(200);
    expect((await api('GET', path, token)).status).toBe(404);
  });

  it('collections hold problems and refuse a second one with the same name', async () => {
    const fx = await createAssignment();
    const token = tokenFor('instructor', fx.instructor);
    const made = await api('POST', '/api/collections', token, { name: 'Week 1' });
    const path = `/api/collections/${made.body.data.collectionId}`;
    expect((await api('POST', '/api/collections', token, { name: 'Week 1' })).status).toBe(409);
    expect((await api('POST', `${path}/items`, token, { problemIds: [fx.problemId] })).status).toBe(200);
    const list = async () => (await api('GET', '/api/collections', token)).body.data;
    expect(await list()).toMatchObject([{ name: 'Week 1', problemCount: 1 }]);
    expect((await api('DELETE', `${path}/items`, token, { problemIds: [fx.problemId] })).status).toBe(200);
    expect((await api('PATCH', path, token, { name: 'Week 2' })).status).toBe(200);
    expect(await list()).toMatchObject([{ name: 'Week 2', problemCount: 0 }]);
    expect((await api('DELETE', path, token)).status).toBe(200);
    expect(await list()).toEqual([]);
  });
});
