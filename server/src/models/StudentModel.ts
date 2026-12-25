import pool from "../config/db";
import logger from "../config/logger";

export interface Student {
  student_id?: number;
  user_id: number;
}

export const getStudentByUserId = async (userId: number): Promise<Student> => {
  const functionName = "getStudentByUserId";
  const query = `SELECT * FROM students WHERE user_id = $1`;
  const result = await pool.query(query, [userId]);
  if (result.rowCount === 0) {
    logger.warn({ fn: functionName, userId }, "Student not found.");
    throw new Error("Student not found");
  }
  return result.rows[0];
};
