import { describe, it, expect, beforeAll, vi, afterEach } from 'vitest';
import pool from '../../src/config/db';
import { getAssignmentById } from '../../src/models/AssignmentModel';
import { getLibraryCodeForAssignment } from '../../src/models/LibraryModel';
import { getAssignmentTestCases } from '../../src/models/ProblemModel';
import { createUser, languageId, one } from '../helpers/fixtures';
import { tokenFor, useApi } from '../helpers/api';

/** What an assignment with several problems looks like once loaded. */

const api = useApi();
afterEach(() => vi.restoreAllMocks());

const setup = async () => {
  const instructor = await createUser('instructor');
  const student = await createUser('student');
  const token = tokenFor('instructor', instructor);
  const id = async (sql: string, params: unknown[]): Promise<number> => (await one(`${sql} AS id`, params)).id;
  const code = Math.random().toString(36).slice(2, 12);
  const classroomId = await id(`INSERT INTO classrooms (instructor_id, classroom_name, classroom_code) VALUES ($1, 'T', $2) RETURNING classroom_id`, [instructor.roleId, code]);
  await pool.query(`INSERT INTO classroom_enrollments (classroom_id, student_id) VALUES ($1, $2)`, [classroomId, student.roleId]);
  const groupId = await id(`INSERT INTO lab_groups (classroom_id, name) VALUES ($1, 'G') RETURNING group_id`, [classroomId]);
  await pool.query(`INSERT INTO lab_group_enrollments (group_id, classroom_id, student_id) VALUES ($1, $2, $3)`, [groupId, classroomId, student.roleId]);

  const problem = (title: string, runtime = 'standard') =>
    id(`INSERT INTO problems (instructor_id, title, description, runtime, build_command) VALUES ($1, $2, 'about it', $3, NULL) RETURNING problem_id`, [instructor.roleId, title, runtime]);
  const test = (problemId: number, input: string | null, expected: string, isPublic: boolean, schemaId: number | null = null) =>
    id(`INSERT INTO problem_test_cases (problem_id, input, expected_output, is_public, schema_library_id) VALUES ($1, $2, $3, $4, $5) RETURNING test_case_id`, [problemId, input, expected, isPublic, schemaId]);
  const library = async (name: string) => {
    const libraryId = await id(`INSERT INTO libraries (instructor_id, name) VALUES ($1, $2) RETURNING library_id`, [instructor.roleId, name]);
    await pool.query(`INSERT INTO library_files (library_id, language_id, content) VALUES ($1, $2, $3)`, [libraryId, python, `# ${name}`]);
    return libraryId;
  };

  const python = await languageId('python');
  const schemaId = await id(`INSERT INTO schema_libraries (instructor_id, name, setup_sql) VALUES ($1, 'S', 'CREATE TABLE t()') RETURNING schema_library_id`, [instructor.roleId]);
  const text = await problem('Text');
  const sql = await problem('Sql');
  const systems = await problem('Systems', 'systems');
  const tests = {
    changed: await test(text, 'plain', 'plain out', true),
    hidden: await test(text, 'secret', 'secret out', false),
    schema: await test(sql, 'ignored', 'rows', true, schemaId),
    empty: await test(systems, null, 'sys', false),
  };
  for (const [path, role] of [['b.c', 'template'], ['a.c', 'template'], ['x.h', 'readonly'], ['harness.c', 'hidden']]) {
    await pool.query(`INSERT INTO problem_files (problem_id, path, content, role) VALUES ($1, $2, $2, $3)`, [systems, path, role]);
  }
  const [first, second] = [await library('first'), await library('second')];

  const made = await api('POST', '/api/assignments', token, {
    classroomId, title: 'Set', grading_method: 'Automatic', groupId,
    publish_date: new Date(Date.now() - 1000).toISOString(),
    testCaseOverrides: [{ testCaseId: tests.changed, input: 'for G', expectedOutput: 'G out' }],
    problems: [
      { problemId: text, points: 10, position: 0, languages: [{ languageId: python, initial_code: 'start' }], libraryIds: [second, first] },
      { problemId: systems, points: 30, position: 1 },
      { problemId: sql, points: 20, position: 2, languages: [{ languageId: python }], libraryIds: [] },
    ],
  });
  expect(made.status, made.body.message).toBe(201);
  const { assignmentId } = made.body.data;
  return { assignmentId, classroomId, text, sql, systems, tests, first, second, token, studentToken: tokenFor('student', student) };
};

let a: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => { a = await setup(); });

const load = async (token: string) => (await api('GET', `/api/assignments/${a.assignmentId}`, token)).body.data.assignment;
const inputs = (testCases: any[]) => testCases.map((t) => [t.testCaseId, t.input, t.expectedOutput, t.isPublic]);

describe('an assignment with several problems', () => {
  it('gives the teacher every problem in order, with its own tests, files, code and points', async () => {
    const data = await load(a.token);
    expect(data.problems.map((p: any) => [p.problem.problemId, p.problem.title, p.points, p.position])).toEqual([
      [a.text, 'Text', 10, 0], [a.systems, 'Systems', 30, 1], [a.sql, 'Sql', 20, 2],
    ]);
    const [text, systems, sql] = data.problems;
    expect(inputs(text.problem.testCases)).toEqual([[a.tests.changed, 'for G', 'G out', true], [a.tests.hidden, 'secret', 'secret out', false]]);
    expect(inputs(sql.problem.testCases)).toEqual([[a.tests.schema, 'CREATE TABLE t()', 'rows', true]]);
    expect(inputs(systems.problem.testCases)).toEqual([[a.tests.empty, '', 'sys', false]]);
    expect(systems.problem.files.map((f: any) => [f.path, f.role])).toEqual([['a.c', 'template'], ['b.c', 'template'], ['x.h', 'readonly']]);
    expect(text.problem.files).toEqual([]);
    expect(text.languages).toMatchObject([{ language: { name: 'python' }, initial_code: 'start' }]);
    expect(sql.languages).toHaveLength(1);
    expect(systems.languages).toEqual([]);
  });

  it('repeats the first problem as the assignment\'s own', async () => {
    const data = await load(a.token);
    expect(data.problem).toEqual(data.problems[0].problem);
    expect(data.languages).toEqual(data.problems[0].languages);
  });

  it('hides private tests from the student', async () => {
    const data = await load(a.studentToken);
    expect(data.problems.map((p: any) => p.problem.testCases.length)).toEqual([1, 0, 1]);
    expect(data.problem.testCases).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain('secret');
    expect(data).not.toHaveProperty('grading_method');
  });

  it('judges with the same test cases', async () => {
    expect((await getAssignmentTestCases(a.assignmentId, a.text)).map((t) => t.input)).toEqual(['for G', 'secret']);
    expect((await getAssignmentTestCases(a.assignmentId)).map((t) => t.input)).toEqual(['for G', 'secret']);
    expect((await getAssignmentTestCases(a.assignmentId, a.sql)).map((t) => t.input)).toEqual(['CREATE TABLE t()']);
  });

  it('takes the same number of queries however many problems there are', async () => {
    const query = vi.spyOn(pool, 'query');
    await getAssignmentById(a.assignmentId);
    expect(query.mock.calls.length).toBeLessThanOrEqual(5);
  });

  it('is in the class lists without its test cases', async () => {
    for (const token of [a.token, a.studentToken]) {
      const { body } = await api('GET', `/api/classrooms/${a.classroomId}`, token);
      const [listed] = body.data.assignments;
      expect(listed).toMatchObject({ assignmentId: a.assignmentId, problemId: a.text, problem: { title: 'Text' } });
      expect(listed.problem).not.toHaveProperty('testCases');
    }
  });
});

describe('library code', () => {
  it('is joined in the order it was linked, for that problem and language only', async () => {
    expect(await getLibraryCodeForAssignment(a.assignmentId, 'python', a.text)).toBe('# second\n\n# first');
    expect(await getLibraryCodeForAssignment(a.assignmentId, 'python')).toBe('# second\n\n# first');
    expect(await getLibraryCodeForAssignment(a.assignmentId, 'cpp', a.text)).toBeNull();
    expect(await getLibraryCodeForAssignment(a.assignmentId, 'python', a.sql)).toBeNull();
  });
});

describe('changing an assignment', () => {
  const changes = { title: '  New name ', description: '', due_date: '2027-03-01T10:00:00.000Z', max_submissions: null };
  const put = (token: string, body: unknown) => api('PUT', `/api/assignments/${a.assignmentId}`, token, body as any);

  it('changes what may change, and leaves the problems and points', async () => {
    const before = await load(a.token);
    expect((await put(a.token, { ...changes, points: 1, problems: [] })).status).toBe(200);
    const after = await load(a.token);
    expect([after.title, after.description, after.dueDate, after.max_submissions]).toEqual(['New name', '', '2027-03-01T10:00:00.000Z', undefined]);
    expect([after.points, after.problems, after.groupId]).toEqual([before.points, before.problems, before.groupId]);
    expect((await put(a.token, { ...changes, due_date: null, max_submissions: 5 })).status).toBe(200);
    expect(await load(a.token)).toMatchObject({ max_submissions: 5 });
    expect((await load(a.token)).dueDate).toBeUndefined();
  });

  it('explains what is wrong, and is only for the owner', async () => {
    expect((await put(a.token, { ...changes, title: ' ' })).body.message).toBe('The title is required.');
    expect((await put(a.token, { ...changes, max_submissions: 0 })).body.message).toBe('The submission limit must be a whole number above 0.');
    expect((await put(a.studentToken, changes)).status).toBe(403);
    expect((await put(tokenFor('instructor', await createUser('instructor')), changes)).status).toBe(404);
  });

  it('does not tell students the lab group', async () => {
    expect(await load(a.studentToken)).not.toHaveProperty('groupId');
  });
});

describe('the publish time', () => {
  const text = { title: 'Week 1', description: 'd', due_date: null, max_submissions: null };
  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
  const seenBy = async (token: string, assignmentId: number) => (await api('GET', `/api/assignments/${assignmentId}`, token)).status;

  it('can change until the assignment opens, and not after', async () => {
    const f = await setup();
    const put = (changes: object) => api('PUT', `/api/assignments/${f.assignmentId}`, f.token, { ...text, ...changes });
    const stored = async () => (await one(`SELECT title, publish_date FROM assignments WHERE assignment_id = $1`, [f.assignmentId]));
    await pool.query(`UPDATE assignments SET publish_date = $2 WHERE assignment_id = $1`, [f.assignmentId, inHours(5)]);
    expect(await seenBy(f.studentToken, f.assignmentId)).toBe(404);

    const later = inHours(30);
    expect((await put({ publish_date: later })).status).toBe(200);
    expect((await stored()).publish_date.toISOString()).toBe(later);
    expect((await put({ publish_date: 'soon' })).status).toBe(400);
    // Without one, or with null, it stays: an empty field must not open the assignment.
    for (const kept of [{}, { publish_date: null }]) expect((await put(kept)).status).toBe(200);
    expect((await stored()).publish_date.toISOString()).toBe(later);

    const passed = inHours(-1);
    expect((await put({ publish_date: passed })).status).toBe(200);
    expect(await seenBy(f.studentToken, f.assignmentId)).toBe(200);

    const refused = await put({ title: 'Other', publish_date: later });
    expect(refused.status).toBe(409);
    expect(refused.body.message).toContain('Students can already see this assignment');
    expect(await stored()).toMatchObject({ title: 'Week 1', publish_date: new Date(passed) });
    expect((await put({ title: 'Other' })).status).toBe(200);
  });
});
