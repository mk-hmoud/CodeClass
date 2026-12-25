import { describe, it, expect } from 'vitest';
import app from '../../src/app';
import { createAdmin, createFullClass, createUser } from '../helpers/fixtures';
import { tokenFor, useApi } from '../helpers/api';

/**
 * Calls every route the app has, as every kind of user, with an empty body,
 * and compares each answer with the stored one. A new route shows up here by
 * itself. After a change that is meant, look at the difference and run
 * `npx vitest run routes -u`.
 */
const api = useApi();

const routes = (): { method: string; path: string }[] => {
  const found: { method: string; path: string }[] = [];
  for (const layer of (app as any)._router.stack) {
    if (layer.name !== 'router') continue;
    const mount = layer.regexp.source.replace('^', '').replace('\\/?(?=\\/|$)', '').replace(/\\\//g, '/').replace(/\\-/g, '-');
    for (const inner of layer.handle.stack) {
      if (!inner.route) continue;
      for (const method of Object.keys(inner.route.methods)) {
        found.push({ method: method.toUpperCase(), path: `${mount}${inner.route.path}`.replace(/\/$/, '') });
      }
    }
  }
  return found;
};

type Fixture = Awaited<ReturnType<typeof createFullClass>> & {
  outsider: { userId: number; roleId: number };
  other: { userId: number; roleId: number };
  admin: { userId: number; roleId: number };
};

const fixture = async (): Promise<Fixture> => ({
  ...(await createFullClass()),
  outsider: await createUser('student'),
  other: await createUser('instructor'),
  admin: await createAdmin(),
});

const idFor = (fx: Fixture, path: string, param: string): string | number => {
  if (path.startsWith('/api/quizzes')) {
    if (param === 'sessionId') return fx.quizSessionId;
    if (param === 'submissionId') return fx.quizSubmissionId;
  }
  if (param === 'sessionId') return fx.labSessionId;
  if (param === 'jobId') return fx.submissionId;
  if (param === 'assetId') return 'missing';
  if (param === 'id') return path.includes('/users/') ? fx.outsider.userId : fx.classroomId;
  const value = (fx as unknown as Record<string, number>)[param];
  if (value === undefined) throw new Error(`No fixture for :${param} in ${path}`);
  return value;
};

const callers = (fx: Fixture): Record<string, string | undefined> => ({
  nobody: undefined,
  student: tokenFor('student', fx.student),
  outsider: tokenFor('student', fx.outsider),
  instructor: tokenFor('instructor', fx.instructor),
  'other instructor': tokenFor('instructor', fx.other),
  admin: tokenFor('admin', fx.admin),
});

describe('every route', () => {
  it.each(routes())('$method $path', async ({ method, path }) => {
    const answers: Record<string, string> = {};
    const call = async (who: string, idOverride?: string) => {
      // A fresh class each time, so no call sees what an earlier one changed.
      const fx = await fixture();
      const url = path.replace(/:(\w+)/g, (_, param) => String(idOverride ?? idFor(fx, path, param)));
      const res = await api(method, url, callers(fx)[who], method === 'GET' ? undefined : {});
      const message = res.body?.message ?? (typeof res.body?.error === 'string' ? res.body.error : undefined);
      return `${res.status} ${message ?? (res.body ? Object.keys(res.body).sort().join(',') : res.type)}`;
    };
    for (const who of ['nobody', 'student', 'outsider', 'instructor', 'other instructor', 'admin']) answers[who] = await call(who);
    if (path.includes(':')) {
      for (const who of ['student', 'instructor', 'admin']) {
        answers[`${who}, id is text`] = await call(who, 'abc');
        answers[`${who}, id is unknown`] = await call(who, '99999999');
      }
    }
    expect(answers).toMatchSnapshot();
  });
});
