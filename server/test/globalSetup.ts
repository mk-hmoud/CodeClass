import { Client, Pool } from 'pg';
import { runMigrations } from '../src/config/migrate';

/**
 * Recreates the codeclass_test database before the run and builds its schema
 * with the real migration runner (empty database -> schema.sql + baseline),
 * which exercises the same path a fresh deployment takes.
 *
 * Needs a Postgres reachable with TEST_DB_HOST / TEST_DB_PORT / TEST_DB_USER /
 * TEST_DB_PASSWORD (defaults: 127.0.0.1:55432, cc/cc). Locally:
 *   docker run -d --rm --name cc-test-pg -e POSTGRES_USER=cc -e POSTGRES_PASSWORD=cc \
 *     -p 127.0.0.1:55432:5432 postgres:16-alpine
 */
export default async function setup(): Promise<void> {
  const conn = {
    host: process.env.TEST_DB_HOST ?? '127.0.0.1',
    port: Number(process.env.TEST_DB_PORT ?? 55432),
    user: process.env.TEST_DB_USER ?? 'cc',
    password: process.env.TEST_DB_PASSWORD ?? 'cc',
  };

  const admin = new Client({ ...conn, database: 'postgres' });
  try {
    await admin.connect();
  } catch (err) {
    throw new Error(
      `Tests need a Postgres at ${conn.host}:${conn.port} (see test/globalSetup.ts): ${(err as Error).message}`
    );
  }
  await admin.query('DROP DATABASE IF EXISTS codeclass_test WITH (FORCE)');
  await admin.query('CREATE DATABASE codeclass_test');
  await admin.end();

  process.env.LOG_LEVEL = 'silent';
  const pool = new Pool({ ...conn, database: 'codeclass_test' });
  await runMigrations(pool);
  await pool.end();
}
