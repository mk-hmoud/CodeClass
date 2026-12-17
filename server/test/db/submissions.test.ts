import { describe, it, expect, afterEach } from 'vitest';
import pool from '../../src/config/db';
import { createSubmission, AttemptLimitReachedError } from '../../src/models/SubmissionModel';
import { finalizeAssignmentSubmission, sweep, submitVerdictKey } from '../../src/services/grading/Finalizer';
import { systemEventEmitter } from '../../src/services/statistics/emitter';
import { fakeRedis } from '../helpers/fakeRedis';
import { createAssignment, one, verdictFor, AssignmentFixture } from '../helpers/fixtures';

const submit = (fx: AssignmentFixture) =>
  createSubmission({ studentId: fx.student.roleId, assignmentId: fx.assignmentId, problemId: fx.problemId, language: 'python', code: 'x' });

const attempts = async (fx: AssignmentFixture) =>
  Number((await one(`SELECT count(*) FROM submission_attempts WHERE assignment_id = $1 AND student_id = $2`, [fx.assignmentId, fx.student.roleId])).count);

const passAll = (fx: AssignmentFixture) => verdictFor(fx.testCaseIds, [true, true, true], [true, true, false]);

const completedEvents: any[] = [];
systemEventEmitter.on('SUBMISSION_COMPLETED', (e: any) => completedEvents.push(e.payload));
afterEach(() => { completedEvents.length = 0; });

describe('attempt limits', () => {
  it('refuses a submission past max_submissions', async () => {
    const fx = await createAssignment({ maxSubmissions: 2 });
    await submit(fx);
    await submit(fx);
    await expect(submit(fx)).rejects.toBeInstanceOf(AttemptLimitReachedError);
    expect(await attempts(fx)).toBe(2);
  });

  it('holds the limit under concurrent submits', async () => {
    const fx = await createAssignment({ maxSubmissions: 2 });
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => submit(fx)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    expect(await attempts(fx)).toBe(2);
  });

  it('keeps only the latest submission per problem', async () => {
    const fx = await createAssignment();
    await submit(fx);
    const latest = await submit(fx);
    const rows = await pool.query(`SELECT submission_id FROM submissions WHERE assignment_id = $1`, [fx.assignmentId]);
    expect(rows.rows.map((r) => r.submission_id)).toEqual([latest]);
  });
});

describe('finalizeAssignmentSubmission', () => {
  it('stores results, grades, and announces exactly once under concurrent callers', async () => {
    const fx = await createAssignment();
    const id = await submit(fx);
    const raw = passAll(fx);
    await Promise.all(Array.from({ length: 5 }, () => finalizeAssignmentSubmission(id, raw)));

    const row = await one(`SELECT status, passed_tests, total_tests, auto_score FROM submissions WHERE submission_id = $1`, [id]);
    expect(row).toMatchObject({ status: 'completed', passed_tests: 3, total_tests: 3 });
    expect(Number(row.auto_score)).toBeGreaterThan(0);
    expect(Number((await one(`SELECT count(*) FROM submission_results WHERE submission_id = $1`, [id])).count)).toBe(3);
    const mine = completedEvents.filter((e) => e.submissionId === id);
    expect(mine).toHaveLength(1);
    // The status route had no auth, so this used to be 0.
    expect(mine[0].studentId).toBe(fx.student.roleId);
    expect(mine[0].publicTotalTests).toBe(2);
  });

  it('gives the attempt back on a compile error', async () => {
    const fx = await createAssignment();
    const id = await submit(fx);
    expect(await attempts(fx)).toBe(1);
    await finalizeAssignmentSubmission(id, JSON.stringify({ status: 'compile_error', error: { errorMessage: 'bad' } }));
    expect((await one(`SELECT status FROM submissions WHERE submission_id = $1`, [id])).status).toBe('error');
    expect(await attempts(fx)).toBe(0);
    expect(completedEvents).toHaveLength(0);
  });

  it('gives the attempt back when the judge fails', async () => {
    const fx = await createAssignment();
    const id = await submit(fx);
    await finalizeAssignmentSubmission(id, JSON.stringify({ status: 'system_error', error: { errorType: 'JUDGE_TIMEOUT' } }));
    expect(await attempts(fx)).toBe(0);
  });

  it('still finalizes when the results cannot be stored', async () => {
    const fx = await createAssignment();
    const id = await submit(fx);
    // test case 999999 does not exist: the results insert fails its foreign key
    const raw = verdictFor([999999], [true], [true]);
    await finalizeAssignmentSubmission(id, raw);
    expect((await one(`SELECT status FROM submissions WHERE submission_id = $1`, [id])).status).toBe('completed');
  });
});

describe('background sweep', () => {
  it('finalizes a submission whose verdict arrived while nobody was polling', async () => {
    const fx = await createAssignment();
    const id = await submit(fx);
    await fakeRedis.set(submitVerdictKey(id), passAll(fx));
    await sweep();
    expect((await one(`SELECT status FROM submissions WHERE submission_id = $1`, [id])).status).toBe('completed');
  });

  it('leaves a submission alone while the judge still has it', async () => {
    const fx = await createAssignment();
    const id = await submit(fx);
    await pool.query(`UPDATE submissions SET submitted_at = now() - interval '30 minutes' WHERE submission_id = $1`, [id]);
    await fakeRedis.lPush('judge:queue', String(id));
    await sweep();
    expect((await one(`SELECT status FROM submissions WHERE submission_id = $1`, [id])).status).toBe('queued');
  });

  it('closes out a job the judge lost and refunds the attempt', async () => {
    const fx = await createAssignment();
    const id = await submit(fx);
    await pool.query(`UPDATE submissions SET submitted_at = now() - interval '30 minutes' WHERE submission_id = $1`, [id]);
    await sweep();
    expect((await one(`SELECT status FROM submissions WHERE submission_id = $1`, [id])).status).toBe('error');
    expect(await attempts(fx)).toBe(0);
  });

  it('does not touch a recent submission that is merely still waiting', async () => {
    const fx = await createAssignment();
    const id = await submit(fx);
    await sweep();
    expect((await one(`SELECT status FROM submissions WHERE submission_id = $1`, [id])).status).toBe('queued');
  });

  it('ignores rows older than its 24h window', async () => {
    const fx = await createAssignment();
    const id = await submit(fx);
    await pool.query(`UPDATE submissions SET submitted_at = now() - interval '3 days' WHERE submission_id = $1`, [id]);
    await sweep();
    expect((await one(`SELECT status FROM submissions WHERE submission_id = $1`, [id])).status).toBe('queued');
  });
});
