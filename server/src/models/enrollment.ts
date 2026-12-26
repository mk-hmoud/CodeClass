import pool from "../config/db";
import { badRequest } from "../utils/errors";

/** Refuses a list of students unless every one of them is in the class. */
export const assertStudentsInClassroom = async (classroomId: number, studentIds: number[]): Promise<void> => {
  const ids = [...new Set(studentIds)];
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM classroom_enrollments WHERE classroom_id = $1 AND student_id = ANY($2::int[])`,
    [classroomId, ids]
  );
  if (rows[0].n !== ids.length) {
    throw badRequest("Some of these students are not in this class. Reload the page and try again.");
  }
};
