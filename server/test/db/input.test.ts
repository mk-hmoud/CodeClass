import { describe, expect, it } from 'vitest';
import pool from '../../src/config/db';
import { createAdmin, createFullClass } from '../helpers/fixtures';
import { tokenFor, useApi } from '../helpers/api';

/**
 * Sends each route a body it accepts, then the same body with one field spoiled
 * at a time. Whatever comes in, the answer is never a server error.
 */
const api = useApi();
type Fixture = Awaited<ReturnType<typeof createFullClass>>;
type Role = 'student' | 'instructor' | 'admin';

const SPOILED: [string, unknown][] = [
  ['missing', undefined], ['null', null], ['empty', ''], ['a number', -1.5], ['a huge number', 1e15], ['a boolean', true],
  ['a list', [null]], ['an object', { a: 1 }], ['text', 'nonsense'], ['long text', 'x'.repeat(300)], ['a zero byte', 'a\0b'],
];

const STRONG = 'Str0ng!pass';
const quiz = (fx: Fixture) => ({
  title: 'Q', description: null, time_limit_minutes: 30, startDate: null, endDate: new Date().toISOString(), shuffleProblems: false,
  problems: [{ problemId: fx.problemId, points: 5, problemOrder: 0 }],
});
const problem = {
  title: 'P', description: 'd', prerequisites: null, learning_outcomes: '', tags: null, outputType: 'text',
  testCases: [{ testCaseId: Date.now(), input: null, expectedOutput: 'x', isPublic: true, schemaLibraryId: null, stdin: '', env: { A: '1' }, compare: 'exact' }],
};
const group = { name: 'G', dayOfWeek: 1, startTime: '09:00:00', endTime: '10:30' };
let n = 0;
const unique = () => `${Date.now()}${n++}`;

const requests: [Role, string, (fx: Fixture) => { path: string; body: Record<string, unknown> }][] = [
  ['instructor', 'POST a class', () => ({ path: '/api/classrooms', body: { name: 'C' } })],
  ['instructor', 'POST a student list', (fx) => ({ path: `/api/classrooms/${fx.classroomId}/students/import`, body: { students: [{ first_name: 'A', last_name: 'B', student_number: Number(unique()) }] } })],
  ['instructor', 'POST a group', (fx) => ({ path: '/api/groups', body: { classroomId: fx.classroomId, ...group } })],
  ['instructor', 'PUT a group', (fx) => ({ path: `/api/groups/${fx.groupId}`, body: group })],
  ['instructor', 'PUT a roster', (fx) => ({ path: `/api/groups/${fx.groupId}/roster`, body: { studentIds: [fx.student.roleId] } })],
  ['instructor', 'POST rosters', (fx) => ({ path: '/api/groups/import-rosters', body: { classroomId: fx.classroomId, buckets: [{ groupNumber: 7, studentIds: [fx.student.roleId] }] } })],
  ['instructor', 'POST a lab session', (fx) => ({ path: '/api/attendance/sessions', body: { classroomId: fx.classroomId, groupId: fx.groupId, sessionDate: '2026-12-01' } })],
  ['instructor', 'PUT attendance', (fx) => ({ path: `/api/attendance/sessions/${fx.labSessionId}`, body: { records: [{ studentId: fx.student.roleId, status: 'present' }] } })],
  ['instructor', 'POST a problem', () => ({ path: '/api/problems', body: { ...problem, runtime: 'systems', buildCommand: 'make', entrypoint: './app', files: [{ path: 'a.c', content: '', role: 'template' }] } })],
  ['instructor', 'PUT a problem', (fx) => ({ path: `/api/problems/${fx.problemId}`, body: problem })],
  ['instructor', 'POST a library', () => ({ path: '/api/libraries', body: { name: 'L', description: null, files: [{ languageId: 1, content: 'x' }] } })],
  ['instructor', 'PUT a library', (fx) => ({ path: `/api/libraries/${fx.libraryId}`, body: { name: 'L', description: null, files: [] } })],
  ['instructor', 'POST a schema library', () => ({ path: '/api/schema-libraries', body: { name: unique(), description: '', setupSql: 'x' } })],
  ['instructor', 'POST a collection', () => ({ path: '/api/collections', body: { name: unique() } })],
  ['instructor', 'POST collection items', (fx) => ({ path: `/api/collections/${fx.collectionId}/items`, body: { problemIds: [fx.problemId] } })],
  ['instructor', 'POST an assignment', (fx) => ({
    path: '/api/assignments',
    body: {
      classroomId: fx.classroomId, problemId: fx.problemId, title: 'A', description: '', points: 10, grading_method: 'Automatic', max_submissions: 3,
      publish_date: new Date().toISOString(), due_date: '', grade_release_mode: 'manual', libraryId: fx.libraryId, groupId: fx.groupId,
      problems: [{ problemId: fx.problemId, points: 10, position: 0, languages: [{ languageId: 1, initial_code: '' }], libraryIds: [fx.libraryId] }],
      testCaseOverrides: [], languages: [{ languageId: 1 }],
    },
  })],
  ['instructor', 'POST a grade', (fx) => ({ path: `/api/submissions/${fx.submissionId}/grade`, body: { manualScore: 5, feedback: null } })],
  ['instructor', 'POST an export', (fx) => ({ path: `/api/export/${fx.assignmentId}/csv`, body: { includeFields: ['name'] } })],
  ['instructor', 'POST a quiz', (fx) => ({ path: '/api/quizzes', body: { classroomId: fx.classroomId, ...quiz(fx) } })],
  ['instructor', 'PUT a quiz', (fx) => ({ path: `/api/quizzes/${fx.quizId}`, body: quiz(fx) })],
  ['admin', 'POST a user', () => ({ path: '/api/admin/users', body: { first_name: 'A', last_name: '', email: `${unique()}@t.local`, password: STRONG, role: 'student' } })],
  ['admin', 'POST a user list', () => ({ path: '/api/admin/users/bulk', body: { students: [{ first_name: 'A', last_name: 'B', student_number: unique() }] } })],
  ['admin', 'POST an enrolment list', (fx) => ({ path: `/api/admin/classrooms/${fx.classroomId}/enroll-bulk`, body: { emails: ['a@b.c'] } })],
];

/** The body once per field and spoiled value, also for the fields of the first entry of each list. */
const spoil = (body: Record<string, unknown>): { what: string; body: unknown }[] =>
  Object.entries(body).flatMap(([field, value]) => {
    const here = SPOILED.map(([what, bad]) => ({ what: `${field} is ${what}`, body: { ...body, [field]: bad } as unknown }));
    const first = Array.isArray(value) ? value[0] : undefined;
    if (!first || typeof first !== 'object') return here;
    return [...here, ...spoil(first).map((s) => ({ what: `${field}[0].${s.what}`, body: { ...body, [field]: [s.body] } }))];
  });

describe('a request with a wrong field', () => {
  it.each(requests)('%s: %s', async (role, _name, request) => {
    const fx = await createFullClass();
    const token = role === 'admin' ? tokenFor('admin', await createAdmin()) : tokenFor(role, fx[role]);
    const { path, body } = request(fx);
    const method = _name.split(' ')[0];

    await pool.query(`UPDATE assignments SET grading_method = 'Manual' WHERE assignment_id = $1`, [fx.assignmentId]);

    const good = await api(method, path, token, body);
    expect(good.status, JSON.stringify(good.body)).toBeLessThan(300);

    const wrong: string[] = [];
    for (const s of spoil(body)) {
      const res = await api(method, path, token, s.body);
      if (res.status >= 500 || (res.status >= 400 && !res.body?.message)) wrong.push(`${s.what}: ${res.status} ${res.body?.message}`);
    }
    expect(wrong).toEqual([]);
  });
});

it('names a schema library that already exists', async () => {
  const token = tokenFor('instructor', (await createFullClass()).instructor);
  const make = (name: string) => api('POST', '/api/schema-libraries', token, { name, setupSql: 'x' });
  await make('Shop');
  const { schemaLibraryId } = (await make('Bank')).body.data;
  for (const res of [await make('Shop'), await api('PUT', `/api/schema-libraries/${schemaLibraryId}`, token, { name: 'Shop', setupSql: 'x' })]) {
    expect([res.status, res.body.message]).toEqual([409, 'You already have a schema library named "Shop".']);
  }
});

it('explains the problem in words', async () => {
  const fx = await createFullClass();
  const token = tokenFor('instructor', fx.instructor);
  const message = async (path: string, body: object) => (await api('POST', path, token, body)).body.message;
  expect(await message('/api/libraries', {})).toBe('A name is required.');
  expect(await message('/api/libraries', { name: 'x'.repeat(256) })).toBe('A name can have at most 255 characters.');
  expect(await message('/api/problems', { ...problem, testCases: [{ isPublic: 'yes' }] })).toBe('"testCases.0.isPublic" is not valid: Expected boolean, received string.');
  expect(await message('/api/groups', { ...group, classroomId: fx.classroomId, startTime: '25:00' })).toBe('The start time is not a valid time.');
});
