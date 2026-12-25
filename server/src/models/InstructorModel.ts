import pool from "../config/db";
import logger from "../config/logger";

export interface Instructor {
  instructor_id: number;
  user_id: number;
}

export const getInstructorByUserId = async (userId: number): Promise<Instructor> => {
  const functionName = "getInstructorByUserId";
  const query = `SELECT * FROM instructors WHERE user_id = $1`;
  const result = await pool.query(query, [userId]);
  if (result.rowCount === 0) {
    logger.warn({ fn: functionName, userId }, "Instructor not found.");
    throw new Error("Instructor not found");
  }
  return result.rows[0];
};

export const getInstructorIdByClassroom = async (classroomId: number): Promise<number | null> => {
  const functionName = "getInstructorIdByClassroom";
  const query = `
    SELECT instructor_id
    FROM classrooms
    WHERE classroom_id = $1
  `;
  const result = await pool.query(query, [classroomId]);

  if (result.rowCount === 0) {
    logger.warn(
      { fn: functionName, classroomId },
      `Classroom with ID ${classroomId} not found.`
    );
    
    return null;
  }
  return result.rows[0].instructor_id;
};
