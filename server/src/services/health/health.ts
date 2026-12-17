import pool from '../../config/db';
import redisClient from '../../config/redis';
import logger from '../../config/logger';

/** A submission still unfinished after this long means the pipeline is stuck
 *  (the finalizer closes out lost jobs after 20 minutes). */
export const STUCK_AFTER_SEC = 10 * 60;

export interface HealthReport {
  status: 'ok' | 'degraded';
  problems: string[];
  database: boolean;
  redis: boolean;
  judge: { alive: boolean; lastHeartbeatSecAgo: number | null; queued: number; processing: number };
  oldestUnfinishedSubmissionSec: number | null;
  checkedAt: string;
}

/**
 * One look at everything a submission needs: Postgres, Redis, a live judge,
 * and no submission waiting suspiciously long. Meant for an uptime monitor:
 * the route answers 503 when anything is wrong.
 */
export const checkHealth = async (): Promise<HealthReport> => {
  const problems: string[] = [];
  const now = Math.floor(Date.now() / 1000);

  let database = false;
  let oldestUnfinishedSubmissionSec: number | null = null;
  try {
    const { rows } = await pool.query(
      `SELECT EXTRACT(EPOCH FROM now() - min(submitted_at))::int AS age FROM (
         SELECT submitted_at FROM submissions WHERE status IN ('queued','running')
         UNION ALL
         SELECT submitted_at FROM quiz_submissions WHERE status IN ('queued','running')
       ) u`
    );
    database = true;
    oldestUnfinishedSubmissionSec = rows[0]?.age ?? null;
  } catch (err) {
    logger.error({ fn: 'checkHealth', error: err }, `Health: database check failed: ${err}`);
    problems.push('database unreachable');
  }
  if (oldestUnfinishedSubmissionSec !== null && oldestUnfinishedSubmissionSec > STUCK_AFTER_SEC) {
    problems.push(`a submission has been waiting ${Math.round(oldestUnfinishedSubmissionSec / 60)} min`);
  }

  let redis = false;
  const judge: HealthReport['judge'] = { alive: false, lastHeartbeatSecAgo: null, queued: 0, processing: 0 };
  if (redisClient.isReady) {
    try {
      const [beat, queued, processing] = await Promise.all([
        redisClient.get('judge:heartbeat'),
        redisClient.lLen('judge:queue'),
        redisClient.lLen('judge:processing_queue'),
      ]);
      redis = true;
      judge.queued = queued;
      judge.processing = processing;
      if (beat) {
        judge.alive = true;
        judge.lastHeartbeatSecAgo = Math.max(0, now - Number(beat));
      }
    } catch (err) {
      logger.error({ fn: 'checkHealth', error: err }, `Health: redis check failed: ${err}`);
    }
  }
  if (!redis) problems.push('redis unreachable');
  else if (!judge.alive) problems.push('judge not running (no heartbeat)');

  return {
    status: problems.length ? 'degraded' : 'ok',
    problems,
    database,
    redis,
    judge,
    oldestUnfinishedSubmissionSec,
    checkedAt: new Date().toISOString(),
  };
};
