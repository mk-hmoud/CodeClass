import { beforeEach, describe, expect, it, vi } from 'vitest';
import logger from '../../src/config/logger';
import pool, { withTransaction } from '../../src/config/db';
import * as Classrooms from '../../src/models/ClassroomModel';
import { HttpError, notFound, orAnswer } from '../../src/utils/errors';
import { createUser } from '../helpers/fixtures';
import { tokenFor, useApi } from '../helpers/api';

const api = useApi();
beforeEach(() => vi.restoreAllMocks());

/** What a route that fails with `error` answers, and the error lines it wrote. */
const failWith = async (error: unknown) => {
  const logged: any[] = [];
  vi.spyOn(logger, 'error').mockImplementation(((line: object) => { logged.push(line); }) as any);
  vi.spyOn(Classrooms, 'getInstructorClassrooms').mockRejectedValue(error);
  const res = await api('GET', '/api/classrooms/classrooms', tokenFor('instructor', await createUser('instructor')));
  await new Promise((r) => setTimeout(r, 30));
  return { status: res.status, body: res.body, causes: logged.filter((l) => l.err).map((l) => l.err) };
};

describe('a route that fails', () => {
  it('answers with the message meant for the user, and logs nothing', async () => {
    expect(await failWith(notFound('No such class'))).toEqual({
      status: 404, body: { success: false, message: 'No such class' }, causes: [],
    });
  });

  it('hides any other error behind the route\'s own message, and logs it once', async () => {
    const error = new Error('relation "x" does not exist');
    const res = await failWith(error);
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ message: 'Failed to fetch your classes', requestId: expect.any(String) });
    expect(JSON.stringify(res.body)).not.toContain('relation');
    expect(res.causes).toEqual([error]);
  });

  it('does not take over the status of a failed call to another service', async () => {
    expect((await failWith(Object.assign(new Error('bad key'), { status: 401 }))).status).toBe(500);
  });

  it('can replace the reason, which is still logged', async () => {
    const cause = new Error('timeout');
    const error = await orAnswer(502, 'Try again', async () => { throw cause; }).catch((e) => e);
    expect(error).toBeInstanceOf(HttpError);
    const res = await failWith(error);
    expect([res.status, res.body.message, res.causes]).toEqual([502, 'Try again', [cause]]);
    await expect(orAnswer(502, 'Try again', async () => { throw notFound('Gone'); })).rejects.toMatchObject({ status: 404 });
  });
});

it('answers a malformed address with 400', async () => {
  expect((await api('GET', '/api/assets/%E0%A4%A')).status).toBe(400);
});

describe('withTransaction', () => {
  const names = async () => (await pool.query(`SELECT name FROM languages WHERE name LIKE 'tx-%' ORDER BY name`)).rows.map((r) => r.name);

  it('keeps everything, or nothing when the work fails', async () => {
    const add = (name: string, fail = false) => withTransaction(async (client) => {
      await client.query(`INSERT INTO languages (name) VALUES ($1)`, [name]);
      if (fail) throw new Error('stop');
      return name;
    });
    expect(await add('tx-kept')).toBe('tx-kept');
    await expect(add('tx-undone', true)).rejects.toThrow('stop');
    expect(await names()).toEqual(['tx-kept']);
    expect(pool.idleCount).toBe(pool.totalCount);
  });
});
