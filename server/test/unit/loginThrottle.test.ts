import { describe, it, expect, vi } from 'vitest';
import type { Request, Response } from 'express';
import { loginThrottle, recordLoginFailure, LOGIN_LIMITS } from '../../src/middleware/RateLimit';
import { fakeRedis } from '../helpers/fakeRedis';

const req = (email: string, ip = '10.0.0.1') => ({ ip, body: { email } }) as unknown as Request;
const res = () => {
  const r: any = { headers: {} as Record<string, string> };
  r.status = vi.fn(() => r);
  r.json = vi.fn(() => r);
  r.setHeader = vi.fn((k: string, v: string) => { r.headers[k] = v; });
  return r as Response & { status: ReturnType<typeof vi.fn>; headers: Record<string, string> };
};
const allowed = async (r: Request) => {
  const next = vi.fn();
  const out = res();
  await loginThrottle(r, out, next);
  return { ok: next.mock.calls.length === 1, out };
};

describe('loginThrottle', () => {
  it('blocks an account after too many failures, case-insensitively', async () => {
    for (let i = 0; i < LOGIN_LIMITS.perAccount; i++) {
      expect((await allowed(req('Victim@x.edu'))).ok).toBe(true);
      await recordLoginFailure(req('Victim@x.edu'), 'Victim@x.edu');
    }
    const { ok, out } = await allowed(req(' victim@X.edu '));
    expect(ok).toBe(false);
    expect(out.status).toHaveBeenCalledWith(429);
    expect(Number(out.headers['Retry-After'])).toBeGreaterThan(0);
  });

  it('does not let a stranger lock the owner out, until failures come from many addresses', async () => {
    for (let i = 0; i < LOGIN_LIMITS.perAccountAnywhere; i++) {
      if (i === LOGIN_LIMITS.perAccount) expect((await allowed(req('v@x.edu', '10.9.9.9'))).ok).toBe(true);
      const ip = i < LOGIN_LIMITS.perAccount ? '10.0.0.6' : `10.1.${i >> 8}.${i & 255}`;
      await recordLoginFailure(req('v@x.edu', ip), 'v@x.edu');
    }
    expect((await allowed(req('v@x.edu', '10.9.9.9'))).ok).toBe(false);
  });

  it('leaves other accounts alone', async () => {
    for (let i = 0; i < LOGIN_LIMITS.perAccount; i++) await recordLoginFailure(req('a@x.edu', '10.0.0.2'), 'a@x.edu');
    expect((await allowed(req('b@x.edu', '10.0.0.2'))).ok).toBe(true);
  });

  it('blocks an IP spraying many accounts', async () => {
    for (let i = 0; i < LOGIN_LIMITS.perIp; i++) await recordLoginFailure(req(`u${i}@x.edu`, '10.0.0.3'), `u${i}@x.edu`);
    expect((await allowed(req('fresh@x.edu', '10.0.0.3'))).ok).toBe(false);
    expect((await allowed(req('fresh@x.edu', '10.0.0.4'))).ok).toBe(true);
  });

  it('expires its counters', async () => {
    await recordLoginFailure(req('t@x.edu', '10.0.0.5'), 't@x.edu');
    const bucket = Math.floor(Date.now() / 1000 / LOGIN_LIMITS.windowSec);
    expect(fakeRedis.ttl(`login:fail:acct:t@x.edu:10.0.0.5:${bucket}`)).toBe(LOGIN_LIMITS.windowSec * 2);
  });

  it('fails open when Redis is down', async () => {
    fakeRedis.isReady = false;
    try {
      expect((await allowed(req('victim@x.edu'))).ok).toBe(true);
    } finally {
      fakeRedis.isReady = true;
    }
  });
});
