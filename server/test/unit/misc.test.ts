import { describe, it, expect, vi, afterEach } from 'vitest';
import { splitArgs } from '../../src/services/systems/runnerJob';

describe('splitArgs', () => {
  it('splits on commas when present, else on whitespace', () => {
    expect(splitArgs('a, b ,c')).toEqual(['a', 'b', 'c']);
    expect(splitArgs('1  2\n3')).toEqual(['1', '2', '3']);
  });
  it('returns no args for empty input', () => {
    expect(splitArgs(null)).toEqual([]);
    expect(splitArgs('   ')).toEqual([]);
  });
});

describe('getJwtSecret', () => {
  const original = process.env.JWT_SECRET;
  afterEach(() => {
    process.env.JWT_SECRET = original;
    vi.resetModules();
  });

  const load = async () => (await import('../../src/config/jwt')).getJwtSecret;

  it('refuses a missing secret', async () => {
    delete process.env.JWT_SECRET;
    expect(await load().then((f) => () => f())).toThrow(/not set/);
  });

  it('refuses the example placeholders', async () => {
    process.env.JWT_SECRET = 'change_this_to_a_long_random_secret';
    expect(await load().then((f) => () => f())).toThrow(/placeholder/);
    vi.resetModules();
    process.env.JWT_SECRET = 'your_jwt_secret_key';
    expect(await load().then((f) => () => f())).toThrow(/placeholder/);
  });

  it('returns a real secret', async () => {
    process.env.JWT_SECRET = '  a-real-secret  ';
    expect((await load())()).toBe('a-real-secret');
  });
});
