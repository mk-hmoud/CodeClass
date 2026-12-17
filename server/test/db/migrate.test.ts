import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Client, Pool } from 'pg';
import pool from '../../src/config/db';
import { runMigrations, DEFAULT_DB_DIR } from '../../src/config/migrate';

const conn = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
};
const DB = 'codeclass_migrate_test';

const admin = async (sql: string) => {
  const c = new Client({ ...conn, database: 'postgres' });
  await c.connect();
  await c.query(sql);
  await c.end();
};

let dir: string;
let target: Pool;

const write = (rel: string, sql: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), sql);
};
const tableExists = async (name: string) =>
  (await target.query(`SELECT to_regclass($1) IS NOT NULL AS e`, [`public.${name}`])).rows[0].e;

beforeEach(async () => {
  await admin(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin(`CREATE DATABASE ${DB}`);
  target = new Pool({ ...conn, database: DB });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-migrate-'));
  write('schema.sql', 'CREATE TABLE users (id INT); CREATE TABLE from_schema (id INT);');
  write('migrations/2026-01-01_a.sql', 'CREATE TABLE a (id INT);');
  write('migrations/2026-06-01_b.sql', 'CREATE TABLE b (id INT);');
  write('migrations/2027-01-01_c.sql', 'BEGIN; CREATE TABLE c (id INT); COMMIT;');
});

afterEach(async () => {
  await target.end();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('runMigrations', () => {
  it('bootstraps an empty database from schema.sql and records every migration', async () => {
    const r = await runMigrations(target, { dbDir: dir, baselineCutoff: '2026-06-01_b.sql' });
    expect(r.bootstrapped).toBe(true);
    expect(r.baselined).toEqual(['2026-01-01_a.sql', '2026-06-01_b.sql', '2027-01-01_c.sql']);
    expect(r.applied).toEqual([]);
    expect(await tableExists('from_schema')).toBe(true);
    expect(await tableExists('c')).toBe(false);
  });

  it('on an existing hand-migrated database, records up to the cutoff and runs what is newer', async () => {
    await target.query('CREATE TABLE users (id INT)');
    const r = await runMigrations(target, { dbDir: dir, baselineCutoff: '2026-06-01_b.sql' });
    expect(r.bootstrapped).toBe(false);
    expect(r.baselined).toEqual(['2026-01-01_a.sql', '2026-06-01_b.sql']);
    expect(r.applied).toEqual(['2027-01-01_c.sql']);
    expect(await tableExists('a')).toBe(false);
    expect(await tableExists('c')).toBe(true);
  });

  it('runs each new migration once', async () => {
    await target.query('CREATE TABLE users (id INT)');
    await runMigrations(target, { dbDir: dir, baselineCutoff: '2026-06-01_b.sql' });
    write('migrations/2027-02-01_d.sql', 'CREATE TABLE d (id INT);');
    expect((await runMigrations(target, { dbDir: dir })).applied).toEqual(['2027-02-01_d.sql']);
    expect((await runMigrations(target, { dbDir: dir })).applied).toEqual([]);
  });

  it('stops on a failing migration without recording it, and recovers once fixed', async () => {
    await target.query('CREATE TABLE users (id INT)');
    await runMigrations(target, { dbDir: dir, baselineCutoff: '2027-01-01_c.sql' });
    write('migrations/2027-03-01_bad.sql', 'BEGIN; CREATE TABLE e (id INT); SELECT nope FROM missing; COMMIT;');
    await expect(runMigrations(target, { dbDir: dir })).rejects.toThrow(/2027-03-01_bad\.sql/);
    expect(await tableExists('e')).toBe(false);
    write('migrations/2027-03-01_bad.sql', 'CREATE TABLE e (id INT);');
    expect((await runMigrations(target, { dbDir: dir })).applied).toEqual(['2027-03-01_bad.sql']);
  });
});

describe('the repo migrations', () => {
  it('bootstrapped the test database with every migration recorded', async () => {
    const files = fs.readdirSync(path.join(DEFAULT_DB_DIR, 'migrations')).filter((f) => f.endsWith('.sql')).sort();
    const { rows } = await pool.query(`SELECT filename FROM schema_migrations ORDER BY filename`);
    expect(rows.map((r) => r.filename)).toEqual(files);
  });
});
