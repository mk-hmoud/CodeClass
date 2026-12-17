import { describe, it, expect } from 'vitest';
import pool from '../../src/config/db';
import { checkHealth, STUCK_AFTER_SEC } from '../../src/services/health/health';
import { createSubmission } from '../../src/models/SubmissionModel';
import { createAssignment } from '../helpers/fixtures';
import { fakeRedis } from '../helpers/fakeRedis';

const beat = (secAgo = 2) => fakeRedis.set('judge:heartbeat', String(Math.floor(Date.now() / 1000) - secAgo));

describe('checkHealth', () => {
  it('is ok with a live judge and nothing stuck', async () => {
    await pool.query(`UPDATE submissions SET status = 'completed' WHERE status IN ('queued','running')`);
    await pool.query(`UPDATE quiz_submissions SET status = 'completed' WHERE status IN ('queued','running')`);
    await beat();
    await fakeRedis.lPush('judge:queue', '1');
    const h = await checkHealth();
    expect(h.problems).toEqual([]);
    expect(h.status).toBe('ok');
    expect(h.judge).toMatchObject({ alive: true, queued: 1, processing: 0 });
    expect(h.judge.lastHeartbeatSecAgo).toBeLessThan(5);
  });

  it('reports a judge with no heartbeat', async () => {
    const h = await checkHealth();
    expect(h.status).toBe('degraded');
    expect(h.problems).toContain('judge not running (no heartbeat)');
  });

  it('reports redis being down', async () => {
    fakeRedis.isReady = false;
    try {
      const h = await checkHealth();
      expect(h.redis).toBe(false);
      expect(h.problems).toContain('redis unreachable');
    } finally {
      fakeRedis.isReady = true;
    }
  });

  it('reports a submission waiting too long', async () => {
    await beat();
    const fx = await createAssignment();
    const id = await createSubmission({
      studentId: fx.student.roleId, assignmentId: fx.assignmentId, problemId: fx.problemId, language: 'python', code: 'x',
    });
    await pool.query(`UPDATE submissions SET submitted_at = now() - make_interval(secs => $2) WHERE submission_id = $1`, [id, STUCK_AFTER_SEC + 60]);
    const h = await checkHealth();
    expect(h.status).toBe('degraded');
    expect(h.oldestUnfinishedSubmissionSec).toBeGreaterThan(STUCK_AFTER_SEC);
    expect(h.problems.join()).toMatch(/waiting \d+ min/);
    await pool.query(`UPDATE submissions SET status = 'completed' WHERE submission_id = $1`, [id]);
  });
});
