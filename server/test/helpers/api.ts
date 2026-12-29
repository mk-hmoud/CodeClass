import { beforeAll, afterAll } from 'vitest';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import jwt from 'jsonwebtoken';
import app from '../../src/app';
import { getJwtSecret } from '../../src/config/jwt';

export const tokenFor = (role: 'student' | 'instructor' | 'admin', u: { userId: number; roleId: number }) =>
  jwt.sign({ id: u.userId, email: `${role}@test.local`, role, role_id: u.roleId }, getJwtSecret());

export interface ApiResponse {
  status: number;
  type: string;
  body: any;
  bytes: Buffer;
}

/** Serves the app for the current test file and returns a function to call it.
 *  A string body is sent as it is; `from` is the visitor's address, as nginx passes it on. */
export const useApi = () => {
  let server: Server;
  let base: string;
  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  return async (method: string, path: string, token?: string, body?: unknown, from?: string): Promise<ApiResponse> => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(from ? { 'x-forwarded-for': from } : {}) },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const bytes = Buffer.from(await res.arrayBuffer());
    const type = res.headers.get('content-type') ?? '';
    return { status: res.status, type, bytes, body: type.includes('json') ? JSON.parse(bytes.toString()) : undefined };
  };
};
