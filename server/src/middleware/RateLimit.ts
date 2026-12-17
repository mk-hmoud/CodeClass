import { Request, Response, NextFunction } from 'express';
import redisClient from '../config/redis';
import logger from '../config/logger';

const envInt = (name: string, fallback: number): number => {
  const v = parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

/**
 * Per-user limits on the routes that queue judge jobs. Each judge worker runs
 * one sandbox container at a time, so one user scripting Run in a loop could
 * otherwise occupy every worker and stall a whole lab's submissions. The
 * defaults sit well above what a person clicking buttons can reach (the editor
 * polls each job before allowing the next) and are tunable from .env.
 */
export const JUDGE_LIMITS = {
  run: { limit: envInt('RATE_LIMIT_RUN_PER_MIN', 30), windowSec: 60 },
  submit: { limit: envInt('RATE_LIMIT_SUBMIT_PER_MIN', 10), windowSec: 60 },
  previewGrade: { limit: envInt('RATE_LIMIT_PREVIEW_PER_MIN', 30), windowSec: 60 },
  quizSubmit: { limit: envInt('RATE_LIMIT_QUIZ_SUBMIT_PER_MIN', 10), windowSec: 60 },
};

/**
 * Fixed-window counter in Redis, keyed by user. Must run after authMiddleware.
 * Fails open: if Redis is down the handler itself answers 503, so refusing
 * here as well would only hide the real error.
 */
export const rateLimit = (name: string, opts: { limit: number; windowSec: number }) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user || !redisClient.isReady) {
      next();
      return;
    }
    const bucket = Math.floor(Date.now() / 1000 / opts.windowSec);
    const key = `ratelimit:${name}:${req.user.id}:${bucket}`;
    try {
      const [count] = (await redisClient.multi().incr(key).expire(key, opts.windowSec * 2).exec()) as unknown as [number];
      if (count > opts.limit) {
        const retryAfter = opts.windowSec - (Math.floor(Date.now() / 1000) % opts.windowSec);
        logger.warn({ fn: 'rateLimit', name, userId: req.user.id, count }, `Rate limit hit for ${name}`);
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({
          success: false,
          error: 'Too many requests',
          message: `Too many requests. Try again in ${retryAfter}s.`,
        });
        return;
      }
    } catch (err) {
      logger.error({ fn: 'rateLimit', name, error: err }, `Rate limiter failed, letting request through: ${err}`);
    }
    next();
  };

/** Above this many waiting jobs, Run requests are turned away so graded
 *  submissions are not stuck behind a backlog of practice runs. */
const RUN_QUEUE_LIMIT = envInt('JUDGE_RUN_QUEUE_LIMIT', 100);

export const runBackpressure = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  if (!redisClient.isReady) {
    next();
    return;
  }
  try {
    const waiting = await redisClient.lLen('judge:queue');
    if (waiting > RUN_QUEUE_LIMIT) {
      logger.warn({ fn: 'runBackpressure', waiting }, `Judge queue at ${waiting}, refusing run`);
      res.setHeader('Retry-After', '15');
      res.status(503).json({
        success: false,
        error: 'Judge busy',
        message: 'The judge is busy right now. Try running again in a few seconds; submitting still works.',
      });
      return;
    }
  } catch (err) {
    logger.error({ fn: 'runBackpressure', error: err }, `Queue length check failed: ${err}`);
  }
  next();
};

/**
 * Failed-login throttle. Only failures count, so a lab full of students
 * logging in at once is never slowed down. Two counters per 15-minute window:
 * one per account, against guessing one person's password, and a much higher
 * one per IP, against spraying many accounts (set high because a whole
 * classroom can share one address).
 */
export const LOGIN_LIMITS = {
  perAccount: envInt('LOGIN_FAILURES_PER_ACCOUNT', 10),
  perIp: envInt('LOGIN_FAILURES_PER_IP', 100),
  windowSec: 15 * 60,
};

const loginKeys = (req: Request, email: unknown) => {
  const bucket = Math.floor(Date.now() / 1000 / LOGIN_LIMITS.windowSec);
  const account = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return {
    account: account ? `login:fail:acct:${account}:${bucket}` : null,
    ip: `login:fail:ip:${req.ip ?? 'unknown'}:${bucket}`,
  };
};

export const loginThrottle = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  if (!redisClient.isReady) {
    next();
    return;
  }
  try {
    const keys = loginKeys(req, req.body?.email);
    const [ip, account] = await Promise.all([
      redisClient.get(keys.ip),
      keys.account ? redisClient.get(keys.account) : Promise.resolve(null),
    ]);
    if (Number(ip ?? 0) >= LOGIN_LIMITS.perIp || Number(account ?? 0) >= LOGIN_LIMITS.perAccount) {
      const retryAfter = LOGIN_LIMITS.windowSec - (Math.floor(Date.now() / 1000) % LOGIN_LIMITS.windowSec);
      logger.warn({ fn: 'loginThrottle', ip: req.ip, email: req.body?.email }, 'Login throttled after repeated failures');
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        success: false,
        message: `Too many failed login attempts. Try again in ${Math.ceil(retryAfter / 60)} minute(s).`,
      });
      return;
    }
  } catch (err) {
    logger.error({ fn: 'loginThrottle', error: err }, `Login throttle check failed, letting request through: ${err}`);
  }
  next();
};

/** Called by the login handler on a wrong email or password. */
export const recordLoginFailure = async (req: Request, email: unknown): Promise<void> => {
  if (!redisClient.isReady) return;
  try {
    const keys = loginKeys(req, email);
    const m = redisClient.multi().incr(keys.ip).expire(keys.ip, LOGIN_LIMITS.windowSec * 2);
    if (keys.account) m.incr(keys.account).expire(keys.account, LOGIN_LIMITS.windowSec * 2);
    await m.exec();
  } catch (err) {
    logger.error({ fn: 'recordLoginFailure', error: err }, `Could not record login failure: ${err}`);
  }
};
