import { vi, beforeEach } from 'vitest';
import { fakeRedis } from './helpers/fakeRedis';

// Runs before every test file, ahead of its imports: point the app's config at
// the test database (prepared by globalSetup) and swap Redis for the fake.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-tests';
process.env.DB_HOST = process.env.TEST_DB_HOST ?? '127.0.0.1';
process.env.DB_PORT = process.env.TEST_DB_PORT ?? '55432';
process.env.DB_USER = process.env.TEST_DB_USER ?? 'cc';
process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD ?? 'cc';
process.env.DB_NAME = 'codeclass_test';

vi.mock('../src/config/redis', () => ({ default: fakeRedis }));

beforeEach(() => {
  fakeRedis.reset();
});
