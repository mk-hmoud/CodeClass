import pool, { withTransaction } from "../config/db";
import { Classroom, Assignment } from "../types";
import { getAssignmentsForClassroom, getAssignmentsForStudentClassroom, studentVisibleAssignmentSql, assignmentCompletedSql, ungradedCountSql } from "./AssignmentModel";
import { badRequest, conflict, forbidden, notFound } from "../utils/errors";

export const createClassroom = async (
  data: Omit<Classroom, 'id' | 'created_at'>
): Promise<Classroom> => {
  const insertQuery = `
    INSERT INTO classrooms (instructor_id, classroom_name, classroom_code)
    VALUES ($1, $2, $3)
    RETURNING classroom_id, classroom_name, classroom_code, instructor_id, created_at
  `;
  const result = await pool.query(insertQuery, [
    data.instructor,
    data.name,
    data.code,
  ]);
  const row = result.rows[0];
  const classroom: Classroom = {
    id: row.classroom_id,
    name: row.classroom_name,
    code: row.classroom_code,
    instructor: String(row.instructor_id),
    announcements: [],
    discussions: [],
    active: true,
    completion: 0,
    created_at: row.created_at,
  };
  return classroom;
};

export const getInstructorClassroomById = async (classroomId: number): Promise<Classroom> => {
  const classroomRes = await pool.query(
    `SELECT classroom_id AS id, classroom_name AS name, classroom_code AS code, created_at 
     FROM classrooms 
     WHERE classroom_id = $1`,
    [classroomId]
  );
  const classroomData = classroomRes.rows[0];

  const studentsRes = await pool.query(
    `SELECT s.student_id, u.email, CONCAT(u.first_name, ' ', u.last_name) AS name, ce.enrollment_date
     FROM classroom_enrollments ce
     JOIN students s ON ce.student_id = s.student_id
     JOIN users u ON s.user_id = u.user_id
     WHERE ce.classroom_id = $1`,
    [classroomId]
  );
  const assignments: Assignment[] = await getAssignmentsForClassroom(classroomId);

  const instructorClassroom: Classroom = {
    ...classroomData,
    students: studentsRes.rows,
    assignments,
  };
  return instructorClassroom;
};

export const getStudentClassroomById = async (
  classroomId: number,
  studentId: number
): Promise<Classroom> => {
  const classroomRes = await pool.query(
    `SELECT
      c.classroom_id AS id,
      c.classroom_name AS name,
      c.classroom_code AS code,
      c.created_at,
      (u.first_name || ' ' || COALESCE(u.last_name, '')) AS instructor,
      COUNT(a.assignment_id) AS "totalAssignments",
      COUNT(a.assignment_id) FILTER (WHERE ${assignmentCompletedSql("$2")}) AS "completedAssignments"
     FROM classrooms c
     JOIN instructors i ON c.instructor_id = i.instructor_id
     JOIN users u ON i.user_id = u.user_id
     LEFT JOIN assignments a
       ON c.classroom_id = a.classroom_id
       AND ${studentVisibleAssignmentSql("$2")}
     WHERE c.classroom_id = $1
     GROUP BY c.classroom_id, c.classroom_name, c.classroom_code, c.created_at, u.first_name, u.last_name`,
    [classroomId, studentId]
  );

  if (classroomRes.rowCount === 0) {
    throw notFound("Classroom not found");
  }
  const classroomData = classroomRes.rows[0];
  const assignments = await getAssignmentsForStudentClassroom(classroomId, studentId);
  
  return {
    ...classroomData,
    assignments,
    totalAssignments: parseInt(classroomData.totalAssignments),
    completedAssignments: parseInt(classroomData.completedAssignments)
  };
};

export const deleteClassroom = async (classroomId: number): Promise<void> => {
  const deleteQuery = `
    DELETE FROM classrooms
    WHERE classroom_id = $1
  `;
  await pool.query(deleteQuery, [classroomId]);
};

export const getInstructorClassrooms = async (
  instructorId: number
): Promise<Classroom[]> => {
  const query = `
    SELECT 
      c.classroom_id AS id,
      c.classroom_name AS name,
      c.classroom_code AS code,
      c.status AS status,
      COALESCE(e.student_count, 0) AS students_num,
      COALESCE(a.assignment_count, 0) AS "totalAssignments",
      COALESCE(a.to_grade, 0) AS "toGrade"
    FROM classrooms c
    LEFT JOIN (
      SELECT classroom_id, COUNT(*) AS student_count
      FROM classroom_enrollments
      GROUP BY classroom_id
    ) e ON c.classroom_id = e.classroom_id
    LEFT JOIN (
      SELECT classroom_id, COUNT(*) AS assignment_count, SUM(${ungradedCountSql})::int AS to_grade
      FROM assignments a
      GROUP BY classroom_id
    ) a ON c.classroom_id = a.classroom_id
    WHERE c.instructor_id = $1;
  `;
  const result = await pool.query(query, [instructorId]);
  return result.rows as Classroom[];
};

/** The student's classes with their progress in each. Only assignments they can
 *  see count, and one is complete once every problem in it is submitted. */
export const getStudentClassrooms = async (
  studentId: number
): Promise<Classroom[]> => {
  const query = `
    SELECT 
      c.classroom_id                    AS id,
      c.classroom_name                  AS name,
      c.classroom_code                  AS code,
      (u.first_name || ' ' || COALESCE(u.last_name, '')) AS instructor,

      p.total               AS "totalAssignments",
      p.completed           AS "completedAssignments",
      p.total - p.completed AS "uncompletedAssignments",
      CASE WHEN p.total = 0 THEN 0
           ELSE ROUND(p.completed * 100.0 / p.total)
      END AS "completion"

    FROM classrooms c
    JOIN classroom_enrollments ce 
      ON c.classroom_id = ce.classroom_id
    JOIN instructors i 
      ON c.instructor_id = i.instructor_id
    JOIN users u 
      ON i.user_id = u.user_id

    LEFT JOIN LATERAL (
      SELECT COUNT(*) AS total,
             COUNT(*) FILTER (WHERE ${assignmentCompletedSql("$1")}) AS completed
        FROM assignments a
       WHERE a.classroom_id = c.classroom_id
         AND ${studentVisibleAssignmentSql("$1")}
    ) p ON TRUE

    WHERE ce.student_id = $1

    ORDER BY c.classroom_name;
  `;

  const result = await pool.query(query, [studentId]);

  return result.rows as unknown as Classroom[];
};

export const joinClassroom = async (studentId: number, code: string): Promise<void> => {
  const classQuery = await pool.query(
    `SELECT classroom_id, status FROM classrooms WHERE classroom_code = $1`,
    [code]
  );
  if (classQuery.rowCount === 0) {
    throw badRequest('Invalid classroom code');
  }
  if (classQuery.rows[0].status === 'archived') {
    throw forbidden('This class is archived and no longer accepts new students');
  }
  const classroomId: number = classQuery.rows[0].classroom_id;

  // The unique constraint decides, so two quick clicks cannot both insert.
  const enrolled = await pool.query(
    `INSERT INTO classroom_enrollments (classroom_id, student_id)
     VALUES ($1, $2)
     ON CONFLICT (classroom_id, student_id) DO NOTHING`,
    [classroomId, studentId]
  );
  if (enrolled.rowCount === 0) {
    throw conflict('Already enrolled in this classroom');
  }
};

/** Takes a student out of the class and its lab group. What they submitted stays,
 *  and is there again if they come back. */
export const removeStudent = async (classroomId: number, studentId: number): Promise<void> => {
  await withTransaction(async (client) => {
    const { rowCount } = await client.query(
      `DELETE FROM classroom_enrollments WHERE classroom_id = $1 AND student_id = $2`,
      [classroomId, studentId]
    );
    if (!rowCount) throw notFound('Student not found in this class');
    await client.query(`DELETE FROM lab_group_enrollments WHERE classroom_id = $1 AND student_id = $2`, [classroomId, studentId]);
  });
};

export const toggleClassroomStatus = async (classroomId: number): Promise<'active' | 'archived'> => {
  const { rows } = await pool.query< { new_status: 'active' | 'archived' } >(`
    UPDATE classrooms
      SET status = CASE WHEN status = 'active' THEN 'archived' ELSE 'active' END
    WHERE classroom_id = $1
    RETURNING status AS new_status
  `, [classroomId]);

  if (!rows.length) {
    throw notFound("Classroom not found");
  }

  return rows[0].new_status;
};

/**
 * Whether the account with this email is a student enrolled in this classroom.
 * Scopes instructor actions (e.g. password re-issue) to their own students.
 */
export const isStudentEnrolledInClassroom = async (
  classroomId: number,
  email: string
): Promise<boolean> => {
  const { rowCount } = await pool.query(
    `SELECT 1
       FROM classroom_enrollments ce
       JOIN students s ON s.student_id = ce.student_id
       JOIN users u    ON u.user_id    = s.user_id
      WHERE ce.classroom_id = $1 AND u.email = $2`,
    [classroomId, email]
  );
  return (rowCount ?? 0) > 0;
};

export const isStudentInClassroom = async (classroomId: number, studentId: number): Promise<boolean> => {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM classroom_enrollments WHERE classroom_id = $1 AND student_id = $2`,
    [classroomId, studentId]
  );
  return (rowCount ?? 0) > 0;
};

/** Whether this account exists because this instructor imported it. */
export const wasAccountCreatedByInstructor = async (email: string, instructorId: number): Promise<boolean> => {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM users WHERE email = $1 AND created_by_instructor_id = $2`,
    [email, instructorId]
  );
  return (rowCount ?? 0) > 0;
};
