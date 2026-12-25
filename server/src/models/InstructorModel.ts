import pool from "../config/db";
import logger from "../config/logger";

export interface Instructor {
  instructor_id: number;
  user_id: number;
}

export const getInstructorByUserId = async (userId: number): Promise<Instructor> => {
  const functionName = "getInstructorByUserId";
  try {
    logger.debug({ fn: functionName, userId }, `Fetching instructor for user ID: ${userId}.`);
    const query = `SELECT * FROM instructors WHERE user_id = $1`;
    const result = await pool.query(query, [userId]);
    if (result.rowCount === 0) {
      logger.warn({ fn: functionName, userId }, "Instructor not found.");
      throw new Error("Instructor not found");
    }
    logger.debug({ fn: functionName, userId }, "Instructor fetched successfully.");
    return result.rows[0];
  } catch (error) {
    logger.error({ fn: functionName, userId, error }, `Error fetching instructor: ${error}`);
    throw error;
  }
};

export const getInstructorIdByClassroom = async (classroomId: number): Promise<number | null> => {
  const functionName = "getInstructorIdByClassroom";
  try {
    logger.debug(
      { fn: functionName, classroomId },
      `Fetching instructor ID for classroom ID: ${classroomId}.`
    );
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

    logger.debug(
      { fn: functionName, classroomId },
      `Instructor ID fetched successfully for classroom ID: ${classroomId}.`
    );
    return result.rows[0].instructor_id;
  } catch (error) {
    logger.error(
      { fn: functionName, classroomId, error },
      `Error fetching instructor ID by classroom: ${error}`
    );
    throw error;
  }
};