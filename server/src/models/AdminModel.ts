import pool from '../config/db';
import logger from "../config/logger";

export interface UserSummary {
  user_id: number;
  email: string;
  first_name: string | null;
  last_name: string | null;
  role: 'admin' | 'instructor' | 'student';
  created_at: string;
}

export async function getAllUsers(): Promise<UserSummary[]> {
  const functionName = 'getAllUsers';
  logger.debug({ fn: functionName }, `Fetching all users for admin`);
  try {
    const query = `
      SELECT 
        u.user_id, 
        u.email, 
        u.first_name, 
        u.last_name,
        u.created_at,
        COALESCE(
          (SELECT 'admin' FROM roles r JOIN user_roles ur ON r.role_id = ur.role_id WHERE ur.user_id = u.user_id AND r.role_name = 'admin' LIMIT 1),
          (SELECT 'instructor' FROM instructors WHERE user_id = u.user_id), 
          (SELECT 'student' FROM students WHERE user_id = u.user_id),
          'student'
        ) as role
      FROM users u
      ORDER BY u.created_at DESC
    `;
    const result = await pool.query(query);
    return result.rows as UserSummary[];
  } catch (error: any) {
    logger.error({ fn: functionName, error }, `Error fetching all users: ${error.message}`);
    throw error;
  }
}

export async function getAllClassroomsAdmin() {
  const query = `
    SELECT 
      c.classroom_id, 
      c.classroom_name, 
      c.classroom_code, 
      c.status,
      c.created_at,
      u.email as instructor_email,
      COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '') as instructor_name,
      (SELECT COUNT(*) FROM classroom_enrollments ce WHERE ce.classroom_id = c.classroom_id) as student_count,
      (SELECT COUNT(*) FROM assignments a WHERE a.classroom_id = c.classroom_id) as assignment_count
    FROM classrooms c
    JOIN instructors i ON c.instructor_id = i.instructor_id
    JOIN users u ON i.user_id = u.user_id
    ORDER BY c.created_at DESC
  `;
  const result = await pool.query(query);
  return result.rows;
}

export async function deleteClassroomAdmin(classroomId: number) {
  await pool.query('DELETE FROM classrooms WHERE classroom_id = $1', [classroomId]);
}

export async function getPlatformAnalytics() {
  const users = await pool.query('SELECT COUNT(*) as count FROM users');
  const classrooms = await pool.query('SELECT COUNT(*) as count FROM classrooms');
  const submissions = await pool.query('SELECT COUNT(*) as count FROM submissions');
  const activeClassrooms = await pool.query("SELECT COUNT(*) as count FROM classrooms WHERE status = 'active'");
  
  return {
    totalUsers: parseInt(users.rows[0].count),
    totalClassrooms: parseInt(classrooms.rows[0].count),
    activeClassrooms: parseInt(activeClassrooms.rows[0].count),
    totalSubmissions: parseInt(submissions.rows[0].count),
  };
}

/** Sets another account's password and ends its sessions. `mustChange` makes the
 *  holder replace it at the next login. */
export async function updateUserPassword(userId: number, passwordHash: string, mustChange: boolean) {
  await pool.query(
    `UPDATE users
        SET password_hash = $1, must_change_password = $3, token_version = token_version + 1
      WHERE user_id = $2`,
    [passwordHash, userId, mustChange]
  );
}

/**
 * Returns the emails actually created and the emails skipped, rather than
 * counts: the caller holds one generated password per student and must hand
 * back credentials only for accounts it really created. A skipped account keeps
 * its existing password, so listing its generated one would be a lie the
 * instructor then reads out to a student.
 */
export async function bulkCreateStudents(students: { email: string, passwordHash: string, firstName: string, lastName: string }[], createdByInstructorId: number | null = null): Promise<{ imported: string[], skipped: string[] }> {
  const client = await pool.connect();
  const imported: string[] = [];
  const skipped: string[] = [];
  
  try {
    await client.query('BEGIN');
    
    const roleRes = await client.query("SELECT role_id FROM roles WHERE role_name = 'student'");
    let studentRoleId = null;
    if (roleRes.rows.length > 0) {
      studentRoleId = roleRes.rows[0].role_id;
    } else {
      const newRole = await client.query("INSERT INTO roles (role_name) VALUES ('student') RETURNING role_id");
      studentRoleId = newRole.rows[0].role_id;
    }

    for (const student of students) {
      const existing = await client.query("SELECT user_id FROM users WHERE email = $1", [student.email]);
      if (existing.rows.length > 0) {
        skipped.push(student.email);
        continue;
      }
      
      const userRes = await client.query(`
        INSERT INTO users (email, password_hash, first_name, last_name, must_change_password, created_by_instructor_id)
        VALUES ($1, $2, $3, $4, TRUE, $5) RETURNING user_id
      `, [student.email, student.passwordHash, student.firstName, student.lastName, createdByInstructorId]);
      
      const userId = userRes.rows[0].user_id;
      
      await client.query("INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)", [userId, studentRoleId]);
      await client.query("INSERT INTO students (user_id) VALUES ($1)", [userId]);
      imported.push(student.email);
    }
    
    await client.query('COMMIT');
    return { imported, skipped };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Sets a fresh hash for each given student email. Returns the emails updated
 * and those that matched no student account, so the caller can list only the
 * credentials that are now real.
 */
export async function resetStudentPasswords(
  updates: { email: string, passwordHash: string }[]
): Promise<{ updated: string[], notFound: string[] }> {
  const fn = "resetStudentPasswords";
  if (updates.length === 0) return { updated: [], notFound: [] };

  const client = await pool.connect();
  const updated: string[] = [];
  const notFound: string[] = [];
  try {
    await client.query('BEGIN');
    for (const { email, passwordHash } of updates) {
      const result = await client.query(
        `UPDATE users u
            SET password_hash = $2, must_change_password = TRUE, token_version = token_version + 1
          WHERE u.email = $1
            AND EXISTS (SELECT 1 FROM students s WHERE s.user_id = u.user_id)
        RETURNING u.user_id`,
        [email, passwordHash]
      );
      if (result.rows.length > 0) updated.push(email);
      else notFound.push(email);
    }
    await client.query('COMMIT');
    logger.info({ fn, updated: updated.length, notFound: notFound.length }, 'Reset student passwords');
    return { updated, notFound };
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error({ fn, error }, `Error resetting student passwords: ${error}`);
    throw error;
  } finally {
    client.release();
  }
}

export async function bulkEnrollToClassroom(classroomId: number, emails: string[]): Promise<{ enrolled: number, notFound: number }> {
  if (emails.length === 0) return { enrolled: 0, notFound: 0 };
  
  const client = await pool.connect();
  let enrolled = 0;
  let notFound = 0;
  
  try {
    const studentsRes = await client.query(`
      SELECT s.student_id, u.email 
      FROM students s 
      JOIN users u ON s.user_id = u.user_id 
      WHERE u.email = ANY($1)
    `, [emails]);
    
    const foundEmails = new Set(studentsRes.rows.map(r => r.email));
    notFound = emails.length - foundEmails.size;
    
    if (studentsRes.rows.length > 0) {
      await client.query('BEGIN');
      
      for (const row of studentsRes.rows) {
        const result = await client.query(`
          INSERT INTO classroom_enrollments (classroom_id, student_id) 
          VALUES ($1, $2) ON CONFLICT (classroom_id, student_id) DO NOTHING RETURNING enrollment_id
        `, [classroomId, row.student_id]);
        
        if (result.rows.length > 0) {
          enrolled++;
        }
      }
      
      await client.query('COMMIT');
    }
    
    return { enrolled, notFound };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
