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

describe('2026-12-26_libraries_in_one_place', () => {
  const file = fs.readFileSync(path.join(DEFAULT_DB_DIR, 'migrations/2026-12-26_libraries_in_one_place.sql'), 'utf8');
  const columns = async () =>
    (await target.query(
      `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1, 2`
    )).rows;

  it('keeps the library each problem was judged with, and can run twice', async () => {
    await target.query(fs.readFileSync(path.join(DEFAULT_DB_DIR, 'schema.sql'), 'utf8'));
    const expected = await columns();
    await target.query(`
      ALTER TABLE assignments ADD COLUMN library_id INT REFERENCES libraries(library_id) ON DELETE SET NULL;
      ALTER TABLE assignment_problems ADD COLUMN library_id INT REFERENCES libraries(library_id) ON DELETE SET NULL;
      INSERT INTO users (user_id, password_hash, first_name, email) VALUES (1, 'x', 'T', 't@test.local');
      INSERT INTO instructors (instructor_id, user_id) VALUES (1, 1);
      INSERT INTO classrooms (classroom_id, instructor_id, classroom_name, classroom_code) VALUES (1, 1, 'C', 'C');
      INSERT INTO libraries (library_id, instructor_id, name) VALUES (1, 1, 'assignment'), (2, 1, 'problem'), (3, 1, 'linked');
      INSERT INTO problems (problem_id, instructor_id, title, description) VALUES (1, 1, 'a', ''), (2, 1, 'b', ''), (3, 1, 'c', '');
      INSERT INTO assignments (assignment_id, classroom_id, grading_method, library_id) VALUES (1, 1, 'Automatic', 1), (2, 1, 'Automatic', NULL);
      INSERT INTO assignment_problems (assignment_id, problem_id, library_id) VALUES (1, 1, NULL), (1, 2, 2), (1, 3, 2), (2, 1, NULL);
      INSERT INTO assignment_problem_libraries (assignment_id, problem_id, library_id) VALUES (1, 3, 3);`);
    await target.query(file);
    await target.query(file);
    const { rows } = await target.query(`SELECT assignment_id, problem_id, library_id FROM assignment_problem_libraries ORDER BY 1, 2`);
    expect(rows.map((r) => Object.values(r))).toEqual([[1, 1, 1], [1, 2, 2], [1, 3, 3]]);
    expect(await columns()).toEqual(expected);
  });
});

it('2026-12-26_one_lab_session_per_day merges doubled sessions and refuses new ones', async () => {
  const file = fs.readFileSync(path.join(DEFAULT_DB_DIR, 'migrations/2026-12-26_one_lab_session_per_day.sql'), 'utf8');
  await target.query(fs.readFileSync(path.join(DEFAULT_DB_DIR, 'schema.sql'), 'utf8'));
  await target.query(`
    ALTER TABLE lab_sessions DROP CONSTRAINT lab_sessions_classroom_id_group_id_session_date_key;
    ALTER TABLE lab_sessions ADD UNIQUE (classroom_id, group_id, session_date);
    INSERT INTO users (user_id, password_hash, first_name, email) VALUES (1, 'x', 'T', 't@test.local'), (2, 'x', 'A', 'a@test.local'), (3, 'x', 'B', 'b@test.local');
    INSERT INTO instructors (instructor_id, user_id) VALUES (1, 1);
    INSERT INTO students (student_id, user_id) VALUES (1, 2), (2, 3);
    INSERT INTO classrooms (classroom_id, instructor_id, classroom_name, classroom_code) VALUES (1, 1, 'C', 'C');
    INSERT INTO lab_sessions (session_id, classroom_id, session_date) VALUES (1, 1, '2026-01-01'), (2, 1, '2026-01-01'), (3, 1, '2026-01-01'), (4, 1, '2026-01-02');
    INSERT INTO lab_attendance (session_id, student_id, status, marked_at) VALUES
      (1, 1, 'absent', '2026-01-01'), (2, 1, 'present', '2026-01-03'), (3, 1, 'excused', '2026-01-02'), (3, 2, 'present', '2026-01-02'), (4, 1, 'absent', '2026-01-02');`);
  await target.query(file);
  await target.query(file);
  const { rows } = await target.query(`SELECT session_id, student_id, status FROM lab_attendance ORDER BY 1, 2`);
  expect(rows.map((r) => Object.values(r))).toEqual([[1, 1, 'present'], [1, 2, 'present'], [4, 1, 'absent']]);
  await expect(target.query(`INSERT INTO lab_sessions (classroom_id, session_date) VALUES (1, '2026-01-01')`)).rejects.toThrow(/duplicate key/);
});
