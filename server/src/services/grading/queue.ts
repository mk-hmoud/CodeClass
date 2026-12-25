import redisClient from '../../config/redis';
import { HttpError } from '../../utils/errors';

/** Refuses the request while Redis, and with it the judge, cannot be reached. */
export const assertJudgeReachable = (message = 'Service temporarily unavailable'): void => {
  if (!redisClient.isReady) throw new HttpError(503, message);
};

/** Hands a job to the judge workers. `extra` is kept beside it, for reading back later. */
export const enqueueJob = async (jobId: string | number, data: object, extra: Record<string, string> = {}): Promise<void> => {
  await redisClient.hSet(`judge:${jobId}`, { data: JSON.stringify(data), createdAt: Date.now().toString(), ...extra });
  await redisClient.lPush('judge:queue', String(jobId));
};
