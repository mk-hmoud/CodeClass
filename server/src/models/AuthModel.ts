import pool, { withTransaction } from '../config/db';
import logger from "../config/logger";
import bcrypt from 'bcrypt';

export interface User {
  user_id: number;
  email: string;
  first_name?: string;
  last_name?: string;
  role: 'admin' | 'instructor' | 'student';
  role_id: number;
}

export interface UserWithPassword extends User {
  password_hash: string;
  must_change_password: boolean;
  token_version: number;
}

/**
 * What a token has to be checked against on every request: whether the account
 * still exists, whether its password changed since the token was issued, and
 * whether a password change is due. Null when the account is gone.
 */
export async function getSessionState(
  userId: number
): Promise<{ tokenVersion: number; mustChangePassword: boolean } | null> {
  const { rows } = await pool.query(
    `SELECT token_version, must_change_password FROM users WHERE user_id = $1`,
    [userId]
  );
  return rows[0]
    ? { tokenVersion: rows[0].token_version, mustChangePassword: rows[0].must_change_password }
    : null;
}

/**
 * Replaces the holder's own password and clears the forced-change flag in one
 * statement, so an interrupted call cannot leave an account with a new password
 * it is still being nagged about (or, worse, the old password and no nag).
 * Ends every existing session; returns the version the next token must carry.
 */
export async function setOwnPassword(userId: number, passwordHash: string): Promise<number> {
  const { rows } = await pool.query(
    `UPDATE users
        SET password_hash = $2, must_change_password = FALSE, token_version = token_version + 1
      WHERE user_id = $1
      RETURNING token_version`,
    [userId, passwordHash]
  );
  return rows[0].token_version;
}

export async function createUser(userData: {
  first_name: string;
  last_name?: string;
  email: string;
  password: string;
  role: 'instructor' | 'student';
}): Promise<User> {
  const { first_name, last_name, email, password, role } = userData;
  return withTransaction(async (client) => {
    const password_hash = await bcrypt.hash(password, 10);
    const userQuery = `
      INSERT INTO users (first_name, last_name, email, password_hash, must_change_password)
      VALUES ($1, $2, $3, $4, TRUE)
      RETURNING user_id, email, first_name, last_name
    `;
    const userResult = await client.query(userQuery, [first_name, last_name || null, email, password_hash]);
    const newUser = userResult.rows[0];

    let role_id: number;
    if (role === 'instructor') {
      const instructorResult = await client.query(
        `INSERT INTO instructors (user_id) VALUES ($1) RETURNING instructor_id as role_id`,
        [newUser.user_id]
      );
      role_id = instructorResult.rows[0].role_id;
    } else {
      const studentResult = await client.query(
        `INSERT INTO students (user_id) VALUES ($1) RETURNING student_id as role_id`,
        [newUser.user_id]
      );
      role_id = studentResult.rows[0].role_id;
    }

    return {
      user_id: newUser.user_id,
      email: newUser.email,
      first_name: newUser.first_name,
      last_name: newUser.last_name,
      role,
      role_id,
    };
  });
}

export async function findUserByEmail(email: string): Promise<UserWithPassword | null> {
  const functionName = 'findUserByEmail';
  const userQuery = `SELECT * FROM users WHERE email = $1`;
  const userResult = await pool.query(userQuery, [email]);
  if (userResult.rows.length === 0) {
    return null;
  }

  const query = `
    SELECT 
      u.user_id, 
      u.email, 
      u.first_name, 
      u.last_name,
      u.password_hash,
      u.must_change_password,
      u.token_version,
      COALESCE(
        (SELECT 'admin' FROM roles r JOIN user_roles ur ON r.role_id = ur.role_id WHERE ur.user_id = u.user_id AND r.role_name = 'admin' LIMIT 1),
        (SELECT 'instructor' FROM instructors WHERE user_id = u.user_id), 
        'student'
      ) as role,
      COALESCE(
        (SELECT ur.role_id FROM roles r JOIN user_roles ur ON r.role_id = ur.role_id WHERE ur.user_id = u.user_id AND r.role_name = 'admin' LIMIT 1),
        (SELECT instructor_id FROM instructors WHERE user_id = u.user_id),
        (SELECT student_id FROM students WHERE user_id = u.user_id)
      ) as role_id
    FROM users u
    WHERE u.email = $1
    AND (
      EXISTS (SELECT 1 FROM roles r JOIN user_roles ur ON r.role_id = ur.role_id WHERE ur.user_id = u.user_id AND r.role_name = 'admin')
      OR EXISTS (SELECT 1 FROM instructors WHERE user_id = u.user_id)
      OR EXISTS (SELECT 1 FROM students WHERE user_id = u.user_id)
    )
  `;
  const result = await pool.query(query, [email]);
  if (result.rows.length === 0) {
    logger.warn({ fn: functionName, email }, `User exists but has no role assigned: ${email}`);
    return null;
  }
  return result.rows[0] as UserWithPassword;
}

export async function findUserById(userId: number): Promise<User | null> {
  const functionName = 'findUserById';
  const query = `
    SELECT 
      u.user_id, 
      u.email, 
      u.first_name, 
      u.last_name,
      COALESCE(
        (SELECT 'admin' FROM roles r JOIN user_roles ur ON r.role_id = ur.role_id WHERE ur.user_id = u.user_id AND r.role_name = 'admin' LIMIT 1),
        (SELECT 'instructor' FROM instructors WHERE user_id = u.user_id), 
        'student'
      ) as role,
      COALESCE(
        (SELECT ur.role_id FROM roles r JOIN user_roles ur ON r.role_id = ur.role_id WHERE ur.user_id = u.user_id AND r.role_name = 'admin' LIMIT 1),
        (SELECT instructor_id FROM instructors WHERE user_id = u.user_id),
        (SELECT student_id FROM students WHERE user_id = u.user_id)
      ) as role_id
    FROM users u
    WHERE u.user_id = $1
    AND (
      EXISTS (SELECT 1 FROM roles r JOIN user_roles ur ON r.role_id = ur.role_id WHERE ur.user_id = u.user_id AND r.role_name = 'admin')
      OR EXISTS (SELECT 1 FROM instructors WHERE user_id = u.user_id)
      OR EXISTS (SELECT 1 FROM students WHERE user_id = u.user_id)
    )
  `;
  const result = await pool.query(query, [userId]);
  if (result.rows.length === 0) {
    logger.warn({ fn: functionName, userId }, `No user found with ID or user has no role: ${userId}`);
    return null;
  }
  return result.rows[0] as User;
}

export async function validateUserPassword(user: UserWithPassword, password: string): Promise<boolean> {
  const isValid = await bcrypt.compare(password, user.password_hash);
  return isValid;
}
