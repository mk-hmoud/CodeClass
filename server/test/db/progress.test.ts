import { describe, it, expect } from 'vitest';
import pool from '../../src/config/db';
import { createSubmission } from '../../src/models/SubmissionModel';
import { finalizeAssignmentSubmission } from '../../src/services/grading/Finalizer';
import { createAssignment, createUser, one, verdictFor, AssignmentFixture } from '../helpers/fixtures';
import { useApi, tokenFor } from '../helpers/api';

/** What students are told about their progress, deadlines and results. */

const api = useApi();

const addProblem = async (fx: AssignmentFixture) => {
  const p = await one(`INSERT INTO problems (instructor_id, title, description) VALUES ($1, 'P2', 'd') RETURNING problem_id`, [fx.instructor.roleId]);
  await pool.query(`INSERT INTO assignment_problems (assignment_id, problem_id, points, position) VALUES ($1, $2, 10, 1)`, [fx.assignmentId, p.problem_id]);
  return p.problem_id as number;
};
const submit = (fx: AssignmentFixture, problemId = fx.problemId) =>
  createSubmission({ studentId: fx.student.roleId, assignmentId: fx.assignmentId, problemId, language: 'python', code: 'x' });

const progress = async (fx: AssignmentFixture) => {
  const token = tokenFor('student', fx.student);
  const list = (await api('GET', '/api/classrooms/classrooms', token)).body.data[0];
  const page = (await api('GET', `/api/classrooms/${fx.classroomId}`, token)).body.data;
  const deadlines = (await api('GET', '/api/assignments/upcoming-deadlines?hours=48', token)).body.data;
  return {
    list: [Number(list.completedAssignments), Number(list.totalAssignments), Number(list.completion)],
    page: [page.completedAssignments, page.totalAssignments],
    deadlines: deadlines.map((d: any) => d.status),
  };
};

describe('student progress', () => {
  it('counts an assignment once, and only when every problem is submitted', async () => {
    const fx = await createAssignment();
    const second = await addProblem(fx);
    expect(await progress(fx)).toEqual({ list: [0, 1, 0], page: [0, 1], deadlines: ['Not Started'] });
    await submit(fx);
    expect(await progress(fx)).toEqual({ list: [0, 1, 0], page: [0, 1], deadlines: ['In Progress'] });
    const id = await submit(fx, second);
    expect(await progress(fx)).toEqual({ list: [1, 1, 100], page: [1, 1], deadlines: [] });
    await finalizeAssignmentSubmission(id, JSON.stringify({ status: 'compile_error' }));
    expect(await progress(fx), 'one did not compile').toEqual({ list: [0, 1, 0], page: [0, 1], deadlines: ['In Progress'] });
  });

  it("leaves out unpublished assignments and other groups' ones", async () => {
    const fx = await createAssignment();
    const g = await one(`INSERT INTO lab_groups (classroom_id, name) VALUES ($1, 'G') RETURNING group_id`, [fx.classroomId]);
    await pool.query(
      `INSERT INTO assignments (classroom_id, title, grading_method, publish_date, group_id)
       VALUES ($1, 'later', 'Automatic', now() + interval '9 days', NULL), ($1, 'other group', 'Automatic', NULL, $2)`,
      [fx.classroomId, g.group_id]
    );
    expect((await progress(fx)).list).toEqual([0, 1, 0]);
  });

  it('says which class a deadline belongs to, for the link on the dashboard', async () => {
    const fx = await createAssignment();
    const { data } = (await api('GET', '/api/assignments/upcoming-deadlines?hours=48', tokenFor('student', fx.student))).body;
    expect(data).toMatchObject([{ id: fx.assignmentId, classroomId: fx.classroomId, title: 'A', course: 'Test' }]);
  });

  it('gives deadlines to students only', async () => {
    const fx = await createAssignment();
    const res = await api('GET', '/api/assignments/upcoming-deadlines', tokenFor('instructor', { ...fx.instructor, roleId: fx.student.roleId }));
    expect(res.status).toBe(403);
  });
});

it("shows the group's own input and answer in the results", async () => {
  const fx = await createAssignment();
  const g = await one(`INSERT INTO lab_groups (classroom_id, name) VALUES ($1, 'G') RETURNING group_id`, [fx.classroomId]);
  await pool.query(`UPDATE assignments SET group_id = $1 WHERE assignment_id = $2`, [g.group_id, fx.assignmentId]);
  await pool.query(`INSERT INTO lab_group_enrollments (group_id, classroom_id, student_id) VALUES ($1, $2, $3)`, [g.group_id, fx.classroomId, fx.student.roleId]);
  await pool.query(`INSERT INTO group_test_case_overrides (test_case_id, group_id, input, expected_output) VALUES ($1, $2, 'group in', 'group out')`, [fx.testCaseIds[0], g.group_id]);
  await finalizeAssignmentSubmission(await submit(fx), verdictFor(fx.testCaseIds, [true, true, true], [true, true, false]));
  const { body } = await api('GET', `/api/assignments/${fx.assignmentId}/my-submission`, tokenFor('student', fx.student));
  const first = body.submission.verdict.testResults.find((r: any) => r.testCaseId === fx.testCaseIds[0]);
  expect(first).toMatchObject({ input: ['group in'], expectedOutput: 'group out' });
});

it('lets a double click on Join enroll once, and no one into an archived class', async () => {
  const fx = await createAssignment();
  const student = tokenFor('student', await createUser('student'));
  const { code } = await one(`SELECT classroom_code AS code FROM classrooms WHERE classroom_id = $1`, [fx.classroomId]);
  await pool.query(`UPDATE classrooms SET classroom_code = upper(classroom_code) WHERE classroom_id = $1`, [fx.classroomId]);
  const both = await Promise.all([1, 2].map(() => api('POST', '/api/classrooms/join', student, { code })));
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  await pool.query(`UPDATE classrooms SET status = 'archived' WHERE classroom_id = $1`, [fx.classroomId]);
  const late = await api('POST', '/api/classrooms/join', tokenFor('student', await createUser('student')), { code });
  expect(late.status).toBe(403);
});

it('names the problem of each submission, its own points, and returns the files', async () => {
  const fx = await createAssignment();
  const second = await addProblem(fx);
  await submit(fx);
  const files = [{ path: 'b.c', content: 'int b;' }, { path: 'a.c', content: 'int a;' }];
  await createSubmission({ studentId: fx.student.roleId, assignmentId: fx.assignmentId, problemId: second, language: 'c', code: 'x', files });
  const { body } = await api('GET', `/api/assignments/${fx.assignmentId}`, tokenFor('instructor', fx.instructor));
  const byProblem = new Map<number, any>(body.data.submissions.map((x: any) => [x.problemId, x]));
  expect(byProblem.size).toBe(2);
  expect(byProblem.get(second)).toMatchObject({ problemTitle: 'P2', problemPoints: 10, languageName: 'c' });
  const mine = await api('GET', `/api/assignments/${fx.assignmentId}/my-submission?problem=${second}`, tokenFor('student', fx.student));
  expect(mine.body.submission.files).toEqual([files[1], files[0]]);
});

it('marks an ended session, but not a wrong current password', async () => {
  const fx = await createAssignment();
  expect((await api('GET', '/api/classrooms/classrooms', 'nonsense')).body.code).toBe('SESSION_ENDED');
  await pool.query(`UPDATE users SET email = 'student@test.local' WHERE user_id = $1`, [fx.student.userId]);
  const wrong = await api('POST', '/api/auth/change-password', tokenFor('student', fx.student), { currentPassword: 'no', newPassword: 'Abcdef12!' });
  expect(wrong.status).toBe(401);
  expect(wrong.body.code).toBeUndefined();
  await pool.query(`UPDATE users SET token_version = token_version + 1 WHERE user_id = $1`, [fx.student.userId]);
  expect((await api('GET', '/api/classrooms/classrooms', tokenFor('student', fx.student))).body.code).toBe('SESSION_ENDED');
});
