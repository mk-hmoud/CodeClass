import fs from 'fs';
import path from 'path';
import { Pool, PoolClient } from 'pg';
import logger from './logger';

/**
 * Applies database migrations at server start, so a deploy no longer needs SQL
 * run by hand on the host.
 *
 * - Empty database: runs db/schema.sql (always kept current), then records
 *   every migration file as applied, since schema.sql already contains them.
 * - Database without a schema_migrations table (every deployment from before
 *   this runner existed): records the files up to BASELINE_CUTOFF as applied
 *   (they were run by hand) and runs anything newer.
 * - Otherwise: runs each file in db/migrations not yet recorded, in filename
 *   (date) order, and records it.
 *
 * A failing migration stops the server from starting: running against a
 * half-migrated schema would be worse. Migration files should be safe to
 * re-run (IF NOT EXISTS etc.), because a crash between a file's own COMMIT and
 * its record being written runs it again on the next start.
 */

/** The newest migration that existed, and was applied by hand everywhere,
 *  when this runner was introduced. Never change this. */
export const BASELINE_CUTOFF = '2026-12-06_problem_assets.sql';

/** Arbitrary constant for pg_advisory_lock, so two server processes starting
 *  together do not both run the same migration. */
const MIGRATION_LOCK_KEY = 7340211;

export const DEFAULT_DB_DIR = path.resolve(__dirname, '../../db');

const listMigrations = (dir: string): string[] =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort() : [];

const tableExists = async (client: PoolClient, name: string): Promise<boolean> => {
  const { rows } = await client.query(`SELECT to_regclass($1) IS NOT NULL AS exists`, [`public.${name}`]);
  return rows[0].exists;
};

const record = (client: PoolClient, files: string[]) =>
  files.length === 0
    ? Promise.resolve()
    : client.query(
        `INSERT INTO schema_migrations (filename) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING`,
        [files]
      );

export interface MigrationResult {
  bootstrapped: boolean;
  baselined: string[];
  applied: string[];
}

export const runMigrations = async (
  pool: Pool,
  opts: { dbDir?: string; baselineCutoff?: string } = {}
): Promise<MigrationResult> => {
  const dbDir = opts.dbDir ?? DEFAULT_DB_DIR;
  const cutoff = opts.baselineCutoff ?? BASELINE_CUTOFF;
  const migrationsDir = path.join(dbDir, 'migrations');
  const files = listMigrations(migrationsDir);
  const result: MigrationResult = { bootstrapped: false, baselined: [], applied: [] };

  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);

    const fresh = !(await tableExists(client, 'users'));
    if (fresh) {
      logger.info({ fn: 'runMigrations' }, 'Empty database: applying schema.sql');
      await client.query(fs.readFileSync(path.join(dbDir, 'schema.sql'), 'utf8'));
      result.bootstrapped = true;
    }

    if (!(await tableExists(client, 'schema_migrations'))) {
      await client.query(`
        CREATE TABLE schema_migrations (
          filename   TEXT PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`);
      result.baselined = fresh ? files : files.filter((f) => f <= cutoff);
      await record(client, result.baselined);
      logger.info(
        { fn: 'runMigrations', count: result.baselined.length },
        `Recorded ${result.baselined.length} migration(s) as already applied`
      );
    }

    const { rows } = await client.query<{ filename: string }>(`SELECT filename FROM schema_migrations`);
    const done = new Set(rows.map((r) => r.filename));
    for (const file of files.filter((f) => !done.has(f))) {
      logger.info({ fn: 'runMigrations', file }, `Applying migration ${file}`);
      try {
        await client.query(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
      } catch (err) {
        // A file with its own BEGIN may have left the session in a failed
        // transaction; clear it so the lock can be released below.
        await client.query('ROLLBACK').catch(() => {});
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
      await record(client, [file]);
      result.applied.push(file);
    }
    if (result.applied.length === 0) {
      logger.info({ fn: 'runMigrations' }, 'Database schema is up to date');
    }
    return result;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => {});
    client.release();
  }
};
