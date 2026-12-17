import { describe, it, expect, vi } from 'vitest';
import type { Request, Response } from 'express';
import { rateLimit, runBackpressure } from '../../src/middleware/RateLimit';
import { fakeRedis } from '../helpers/fakeRedis';

const req = (userId = 1) => ({ user: { id: userId, role: 'student', role_id: 1, email: '' } }) as unknown as Request;
const res = () => {
  const r: any = { headers: {} as Record<string, string> };
  r.status = vi.fn(() => r);
  r.json = vi.fn(() => r);
  r.setHeader = vi.fn((k: string, v: string) => { r.headers[k] = v; });
  return r as Response & { status: ReturnType<typeof vi.fn>; headers: Record<string, string> };
};

describe('rateLimit', () => {
  it('lets requests through up to the limit, then answers 429 with Retry-After', async () => {
    const mw = rateLimit('run', { limit: 3, windowSec: 60 });
    const passed: boolean[] = [];
    let last = res();
    for (let i = 0; i < 4; i++) {
      last = res();
      const next = vi.fn();
      await mw(req(), last, next);
      passed.push(next.mock.calls.length === 1);
    }
    expect(passed).toEqual([true, true, true, false]);
    expect(last.status).toHaveBeenCalledWith(429);
    expect(Number(last.headers['Retry-After'])).toBeGreaterThan(0);
  });

  it('counts each user separately', async () => {
    const mw = rateLimit('run', { limit: 1, windowSec: 60 });
    const a = vi.fn();
    const b = vi.fn();
    await mw(req(1), res(), a);
    await mw(req(2), res(), b);
    expect(a).toHaveBeenCalled();
    expect(b).toHaveBeenCalled();
  });

  it('sets an expiry on its counters', async () => {
    const mw = rateLimit('run', { limit: 5, windowSec: 60 });
    await mw(req(7), res(), vi.fn());
    const bucket = Math.floor(Date.now() / 1000 / 60);
    expect(fakeRedis.ttl(`ratelimit:run:7:${bucket}`)).toBe(120);
  });

  it('fails open when Redis is down', async () => {
    fakeRedis.isReady = false;
    const next = vi.fn();
    await rateLimit('run', { limit: 0, windowSec: 60 })(req(), res(), next);
    expect(next).toHaveBeenCalled();
  });
});

describe('runBackpressure', () => {
  it('refuses runs with 503 once the judge queue is past the limit', async () => {
    for (let i = 0; i < 101; i++) await fakeRedis.lPush('judge:queue', String(i));
    const r = res();
    const next = vi.fn();
    await runBackpressure(req(), r, next);
    expect(next).not.toHaveBeenCalled();
    expect(r.status).toHaveBeenCalledWith(503);
  });

  it('lets runs through when the queue is short', async () => {
    await fakeRedis.lPush('judge:queue', '1');
    const next = vi.fn();
    await runBackpressure(req(), res(), next);
    expect(next).toHaveBeenCalled();
  });
});
