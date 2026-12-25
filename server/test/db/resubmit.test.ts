import { describe, it, expect, vi, afterEach } from 'vitest';
import pool from '../../src/config/db';
import { finalizeAssignmentSubmission } from '../../src/services/grading/Finalizer';
import * as Library from '../../src/models/LibraryModel';
import { fakeRedis } from '../helpers/fakeRedis';
import { createAssignment, one, verdictFor, AssignmentFixture } from '../helpers/fixtures';
import { useApi, tokenFor } from '../helpers/api';

/** A student's graded work survives everything but a newer graded submission. */

const api = useApi();
afterEach(() => vi.restoreAllMocks());

const pass = (fx: AssignmentFixture) => verdictFor(fx.testCaseIds, [true, true, true], [true, true, false]);
const fail = (fx: AssignmentFixture) => verdictFor(fx.testCaseIds, [false, false, false], [true, true, false]);

const submit = (fx: AssignmentFixture, code = 'x') =>
  api('POST', '/api/judge/submit', tokenFor('student', fx.student), {
    assignmentId: fx.assignmentId, problemId: fx.problemId, code, language: 'python',
  });
const rows = async (fx: AssignmentFixture) =>
  (await pool.query(`SELECT submission_id, status, code, final_score FROM submissions WHERE assignment_id = $1 ORDER BY submission_id`, [fx.assignmentId])).rows;
const attempts = async (fx: AssignmentFixture) =>
  (await one(`SELECT count(*)::int AS n FROM submission_attempts WHERE assignment_id = $1`, [fx.assignmentId])).n;
const mine = async (fx: AssignmentFixture) =>
  (await api('GET', `/api/assignments/${fx.assignmentId}/my-submission`, tokenFor('student', fx.student))).body.data;

const graded = async (opts = {}) => {
  const fx = await createAssignment(opts);
  const res = await submit(fx, 'first');
  expect(res.status).toBe(202);
  await finalizeAssignmentSubmission(res.body.data.submissionId, pass(fx));
  return fx;
};

describe('resubmitting graded work', () => {
  for (const kind of ['compile_error', 'system_error']) {
    it(`keeps the earlier grade after a ${kind}`, async () => {
      const fx = await graded();
      const res = await submit(fx, 'second');
      expect((await mine(fx)).code, 'while it is being graded').toBe('first');
      await finalizeAssignmentSubmission(res.body.data.submissionId, JSON.stringify({ status: kind, error: { errorMessage: 'line 1: oops' } }));

      expect(await mine(fx)).toMatchObject({ code: 'first', finalScore: 10, verdict: { status: 'completed' } });
      expect(await attempts(fx)).toBe(1);
      const owner = await api('GET', `/api/assignments/${fx.assignmentId}`, tokenFor('instructor', fx.instructor));
      expect(owner.body.data.submissions.map((s: any) => s.code)).toEqual(['first']);
    });
  }

  it('replaces the earlier grade once the new one is graded, even a lower one', async () => {
    const fx = await graded();
    const res = await submit(fx, 'second');
    await finalizeAssignmentSubmission(res.body.data.submissionId, fail(fx));
    expect(await rows(fx)).toMatchObject([{ code: 'second', status: 'completed', final_score: '0.00' }]);
  });

  it('does not let an older submission graded late replace a newer one', async () => {
    const fx = await createAssignment();
    const a = (await submit(fx, 'old')).body.data.submissionId;
    const b = (await submit(fx, 'new')).body.data.submissionId;
    await finalizeAssignmentSubmission(b, pass(fx));
    await finalizeAssignmentSubmission(a, fail(fx));
    expect(await rows(fx)).toMatchObject([{ code: 'new', final_score: '10.00' }]);
  });

  it('records nothing when grading is unavailable', async () => {
    const fx = await graded();
    fakeRedis.isReady = false;
    expect((await submit(fx)).status).toBe(503);
    fakeRedis.isReady = true;
    vi.spyOn(fakeRedis, 'lPush').mockRejectedValueOnce(new Error('gone'));
    expect((await submit(fx)).status).toBe(503);
    expect(await rows(fx)).toMatchObject([{ code: 'first', status: 'completed' }]);
    expect(await attempts(fx)).toBe(1);
  });

  it('stops instead of judging without the library code', async () => {
    const fx = await graded();
    vi.spyOn(Library, 'getLibraryCodeForAssignment').mockRejectedValue(new Error('db'));
    expect((await submit(fx)).status).toBe(500);
    expect(await rows(fx)).toHaveLength(1);
    const run = await api('POST', '/api/judge/run', tokenFor('student', fx.student), {
      assignmentId: fx.assignmentId, code: 'x', language: 'python', testCases: [],
    });
    expect(run.status).toBe(500);
  });
});

describe('a submission that was not graded', () => {
  it('still shows why after a reload', async () => {
    const fx = await createAssignment();
    const id = (await submit(fx)).body.data.submissionId;
    await finalizeAssignmentSubmission(id, JSON.stringify({ status: 'compile_error', error: { errorMessage: 'line 1: oops' } }));
    expect((await mine(fx)).verdict).toMatchObject({ status: 'compile_error', error: { errorMessage: 'line 1: oops' } });
    const poll = await api('GET', `/api/judge/status/submit/${id}`, tokenFor('student', fx.student));
    expect(poll.body.data).toMatchObject({ status: 'compile_error', error: { errorMessage: 'line 1: oops' } });
  });

  it('is not left "graded" without a score when scoring fails', async () => {
    const fx = await createAssignment();
    const id = (await submit(fx)).body.data.submissionId;
    await pool.query(`ALTER TABLE submissions ADD CONSTRAINT no_score CHECK (submission_id <> ${id} OR auto_score IS NULL)`);
    await expect(finalizeAssignmentSubmission(id, pass(fx))).rejects.toThrow();
    expect(await rows(fx)).toMatchObject([{ status: 'queued' }]);
    await pool.query(`ALTER TABLE submissions DROP CONSTRAINT no_score`);
    await finalizeAssignmentSubmission(id, pass(fx));
    expect(await rows(fx)).toMatchObject([{ status: 'completed', final_score: '10.00' }]);
  });

  it('scores a problem worth 2,000 points', async () => {
    const fx = await graded({ points: 2000 });
    expect(await rows(fx)).toMatchObject([{ final_score: '2000.00' }]);
  });
});

it('refuses submissions and new students in an archived class, but shows the work', async () => {
  const fx = await graded();
  await pool.query(`UPDATE classrooms SET status = 'archived' WHERE classroom_id = $1`, [fx.classroomId]);
  expect((await submit(fx)).status).toBe(403);
  expect((await mine(fx)).code).toBe('first');
});
