import { it, expect, vi, beforeEach } from 'vitest';
import logger from '../../src/config/logger';
import pool from '../../src/config/db';
import { serializeError } from '../../src/utils/serializeError';
import { requestContext } from '../../src/utils/requestContext';
import { createAssignment } from '../helpers/fixtures';
import { useApi, tokenFor } from '../helpers/api';

const api = useApi();
beforeEach(() => vi.restoreAllMocks());

/** Collects the lines written at a level together with who they were for. */
const spy = (level: 'info' | 'error') => {
  const lines: any[] = [];
  vi.spyOn(logger, level).mockImplementation(((data: object) => { lines.push({ ...requestContext.getStore(), ...data }); }) as any);
  return lines;
};
const settle = () => new Promise((r) => setTimeout(r, 30));

it('writes one line per request, with the user and without the query string', async () => {
  const fx = await createAssignment();
  const lines = spy('info');
  await api('GET', '/api/classrooms/classrooms?secret=1', tokenFor('student', fx.student));
  await settle();
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatchObject({ method: 'GET', path: '/api/classrooms/classrooms', status: 200, ip: '127.0.0.1', userId: fx.student.userId, role: 'student' });
  expect(lines[0].requestId).toMatch(/^[0-9a-f]{8}$/);
});

it('ties a database failure to the request, in the log and in the reply', async () => {
  const fx = await createAssignment();
  const lines = spy('error');
  vi.spyOn(pool, 'query').mockRejectedValue(new Error('db down') as never);
  const res = await api('POST', '/api/classrooms/join', tokenFor('student', fx.student), { code: 'X' });
  await settle();
  expect(res.status).toBe(500);
  expect(lines.length).toBeGreaterThan(1);
  expect(new Set(lines.map((l) => l.requestId))).toEqual(new Set([res.body.requestId]));
});

it('logs what went wrong, but not the request an error carries', () => {
  const error = Object.assign(new Error('duplicate'), { code: '23505', config: { headers: { Authorization: 'secret' } }, body: 'code' });
  const out = serializeError(error);
  expect(out).toMatchObject({ message: 'duplicate', code: '23505' });
  expect((out as any).stack).toContain('duplicate');
  expect(JSON.stringify(out)).not.toMatch(/secret|"body"/);
  expect(serializeError('text')).toBe('text');
});
