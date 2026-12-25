import bcrypt from 'bcrypt';
import { generateStudentPassword } from './password';
import { studentEmail } from './studentEmail';

/** A student from an uploaded list, with a fresh one-time password. */
export interface RosterAccount {
  email: string;
  firstName: string;
  lastName: string;
  studentNumber: string;
  password: string;
}

interface RosterRow {
  first_name?: unknown;
  last_name?: unknown;
  student_number?: unknown;
}

/** The usable rows of an uploaded list. Passwords are returned to the uploader
 *  once and never recoverable afterwards: only the hash is stored. */
export const accountsFrom = (rows: unknown, { namesRequired }: { namesRequired: boolean }): RosterAccount[] =>
  (Array.isArray(rows) ? (rows as (RosterRow | null)[]) : [])
    .filter((s): s is RosterRow => Boolean(s?.student_number && (!namesRequired || (s.first_name && s.last_name))))
    .map((s) => ({
      email: studentEmail(s.student_number as string),
      firstName: String(s.first_name ?? '').trim(),
      lastName: String(s.last_name ?? '').trim(),
      studentNumber: String(s.student_number).trim(),
      password: generateStudentPassword(),
    }));

/**
 * Adds the password hashes, eight at a time: bcrypt runs on a few threads, so
 * one by one a 300-student list would take ~25s with most of them idle.
 */
export const withHashes = async (accounts: RosterAccount[]): Promise<(RosterAccount & { passwordHash: string })[]> => {
  const out: (RosterAccount & { passwordHash: string })[] = [];
  for (let i = 0; i < accounts.length; i += 8) {
    out.push(...(await Promise.all(accounts.slice(i, i + 8).map(async (a) => ({ ...a, passwordHash: await bcrypt.hash(a.password, 10) })))));
  }
  return out;
};

/** What the uploader hands out, only for the accounts whose password really changed. */
export const credentialsFor = (accounts: RosterAccount[], emails: string[]) => {
  const changed = new Set(emails);
  return accounts
    .filter((a) => changed.has(a.email))
    .map((a) => ({ first_name: a.firstName, last_name: a.lastName, student_number: a.studentNumber, email: a.email, password: a.password }));
};
