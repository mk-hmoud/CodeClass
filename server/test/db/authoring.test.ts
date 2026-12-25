import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import pool from '../../src/config/db';
import { createSubmission } from '../../src/models/SubmissionModel';
import { createAdmin, createAssignment, createUser, one, AssignmentFixture } from '../helpers/fixtures';
import { useApi, tokenFor } from '../helpers/api';

/** Instructor side: editing and deleting problems, new assignments, exports. */

const api = useApi();
const owner = (fx: AssignmentFixture) => tokenFor('instructor', fx.instructor);

describe('editing a problem', () => {
  it('saves changed, added and removed test cases and keeps the rest', async () => {
    const fx = await createAssignment();
    const path = `/api/problems/${fx.problemId}`;
    await pool.query(`UPDATE problems SET output_type = 'image' WHERE problem_id = $1`, [fx.problemId]);
    const before = (await api('GET', path, owner(fx))).body.data;
    expect(before.testCases.map((t: any) => t.testCaseId)).toEqual(fx.testCaseIds);

    const [a, b] = before.testCases;
    const res = await api('PUT', path, owner(fx), {
      title: 'New', description: 'd',
      testCases: [{ ...a, expectedOutput: 'changed' }, b, { testCaseId: Date.now(), input: 'n', expectedOutput: 'm', isPublic: true }],
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ title: 'New', outputType: 'image' });
    expect(res.body.data.testCases.map((t: any) => [t.input, t.expectedOutput])).toEqual([['in0', 'changed'], ['in1', 'out1'], ['n', 'm']]);
    expect(res.body.data.testCases[0].testCaseId).toBe(fx.testCaseIds[0]);
  });

  it("cannot reach another problem's test cases or remove them all", async () => {
    const fx = await createAssignment();
    const other = await createAssignment();
    const path = `/api/problems/${fx.problemId}`;
    expect((await api('PUT', path, owner(fx), { title: 'T', description: 'd', testCases: [] })).status).toBe(400);
    await api('PUT', path, owner(fx), {
      title: 'T', description: 'd', testCases: [{ testCaseId: other.testCaseIds[0], input: 'mine', expectedOutput: 'x', isPublic: true }],
    });
    expect((await one(`SELECT input FROM problem_test_cases WHERE test_case_id = $1`, [other.testCaseIds[0]])).input).toBe('in0');
  });
});

describe('deleting', () => {
  it('refuses a problem that an assignment uses, and names it', async () => {
    const fx = await createAssignment();
    const res = await api('DELETE', `/api/problems/${fx.problemId}`, owner(fx));
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('"A"');
    await pool.query(`DELETE FROM assignments WHERE assignment_id = $1`, [fx.assignmentId]);
    expect((await api('DELETE', `/api/problems/${fx.problemId}`, owner(fx))).status).toBe(200);
  });

  it('refuses an instructor who still has classes', async () => {
    const fx = await createAssignment();
    const admin = tokenFor('admin', await createAdmin());
    expect((await api('DELETE', `/api/admin/users/${fx.instructor.userId}`, admin)).status).toBe(409);
    expect((await api('DELETE', `/api/admin/users/${(await createUser('instructor')).userId}`, admin)).status).toBe(200);
  });
});

it('says what is wrong with a new assignment', async () => {
  const fx = await createAssignment();
  const make = (extra: object) =>
    api('POST', '/api/assignments', owner(fx), { classroomId: fx.classroomId, problemId: fx.problemId, title: 'T', description: 'd', ...extra });
  for (const bad of [{}, { grading_method: 'Nope' }, { grading_method: 'Manual', points: -1 }, { grading_method: 'Manual', due_date: 'soon' }, { grading_method: 'Manual', max_submissions: 0 }]) {
    const res = await make(bad);
    expect(res.status, JSON.stringify(bad)).toBe(400);
    expect(res.body.message).toBeTruthy();
  }
  expect((await make({ grading_method: 'Manual', points: 10, grade_release_mode: 'on_deadline' })).status).toBe(201);
});

describe('exports', () => {
  const setup = async () => {
    const fx = await createAssignment();
    await pool.query(`UPDATE assignments SET title = 'Lab 2: Shell [a very long title for a sheet]' WHERE assignment_id = $1`, [fx.assignmentId]);
    const p2 = (await one(`INSERT INTO problems (instructor_id, title, description) VALUES ($1, 'Second: one', 'd') RETURNING problem_id`, [fx.instructor.roleId])).problem_id;
    await pool.query(`INSERT INTO assignment_problems (assignment_id, problem_id, points, position) VALUES ($1, $2, 10, 1)`, [fx.assignmentId, p2]);
    const send = (studentId: number, problemId: number, files?: { path: string; content: string }[]) =>
      createSubmission({ studentId, assignmentId: fx.assignmentId, problemId, language: 'python', code: 'x', files });
    const names = ['Şule', 'Çiğdem', 'Çiğdem', 'محمد'];
    for (const [i, n] of names.entries()) {
      const s = await createUser('student');
      await pool.query(`UPDATE users SET first_name = $1, last_name = 'Öz', email = $2 WHERE user_id = $3`, [n, `${fx.assignmentId}${i}@t.local`, s.userId]);
      await send(s.roleId, fx.problemId);
    }
    await send(fx.student.roleId, fx.problemId);
    await send(fx.student.roleId, p2, [{ path: 'main.c', content: 'a' }, { path: 'src/util.c', content: 'b' }]);
    return fx;
  };

  it('puts every submission in the ZIP under a readable name', async () => {
    const fx = await setup();
    const res = await api('POST', `/api/export/${fx.assignmentId}/zip`, owner(fx), { includeFields: ['name'] });
    const names = Object.values((await JSZip.loadAsync(res.bytes)).files).filter((f) => !f.dir).map((f) => f.name);
    expect(names).toHaveLength(7);
    expect(names).toContain(`submissions/P/Şule_Öz_${fx.assignmentId}0.py`);
    expect(names).toContain(`submissions/P/محمد_Öz_${fx.assignmentId}3.py`);
    expect(names.filter((n) => n.startsWith('submissions/Second_one/') && n.endsWith('/src/util.c'))).toHaveLength(1);
  });

  it('names the problem in the CSV and accepts any title for Excel', async () => {
    const fx = await setup();
    const csv = (await api('POST', `/api/export/${fx.assignmentId}/csv`, owner(fx), { includeFields: ['name', 'score'] })).bytes.toString();
    expect(csv.split('\n')[0]).toBe('problem,name,score');
    expect(csv).toContain('Second: one');
    const xlsx = await api('POST', `/api/export/${fx.assignmentId}/excel`, owner(fx), {});
    expect(xlsx.status).toBe(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(xlsx.bytes as any);
    expect(book.worksheets[0].name).toBe('Lab 2  Shell  a very long title');
    expect(book.worksheets[0].rowCount).toBe(7);
  });
});

describe('requests the server cannot use', () => {
  it('answers in JSON', async () => {
    const fx = await createAssignment();
    const cases: [string, string, unknown, number][] = [
      ['POST', '/api/assignments', '{bad', 400],
      ['POST', '/api/assignments', { x: 'x'.repeat(1_100_000) }, 413],
      ['GET', '/api/nope', undefined, 404],
    ];
    for (const [method, path, body, status] of cases) {
      const res = await api(method, path, owner(fx), body);
      expect(res.status).toBe(status);
      expect(res.body).toMatchObject({ success: false, message: expect.any(String) });
    }
    expect((await api('POST', '/api/assignments', owner(fx), { x: 'x'.repeat(200_000) })).status).toBe(400);
  });
});
