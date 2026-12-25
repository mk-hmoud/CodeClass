// Submission attempt counts and limits.
import pool from "../../config/db";
import logger from "../../config/logger";

/** Attempts left, or null when the assignment has no limit. */
export async function getRemainingAttempts(
  assignmentId: number,
  studentId: number,
  problemId?: number
): Promise<number | null> {
  const functionName = "getRemainingAttempts";
  logger.debug(
    { fn: functionName, assignmentId, studentId },
    `Checking remaining attempts for assignment ${assignmentId} and student ${studentId}`
  );

  try {
    logger.debug({ fn: functionName, assignmentId }, `Getting max submission attempts for assignment ${assignmentId}`);
    const assignRes = await pool.query<{ max_submissions: number | null }>(
      `
      SELECT max_submissions
      FROM assignments
      WHERE assignment_id = $1
      `,
      [assignmentId]
    );

    if (assignRes.rowCount === 0) {
      logger.warn({ fn: functionName, assignmentId }, `Assignment ${assignmentId} not found`);
      throw new Error("Assignment not found");
    }

    const maxAttempts = assignRes.rows[0].max_submissions;
    logger.debug(
      { fn: functionName, assignmentId, maxAttempts },
      `Max attempts for assignment ${assignmentId}: ${maxAttempts === null ? 'Unlimited' : maxAttempts}`
    );

    if (maxAttempts === null) {
      logger.debug(
        { fn: functionName, assignmentId, studentId },
        `No attempt limit for assignment ${assignmentId}`
      );
      return null;
    }

    
    logger.debug(
      { fn: functionName, assignmentId, studentId },
      `Counting submission attempts in submission_attempts for assignment ${assignmentId} and student ${studentId}`
    );
    const countRes = await pool.query<{ cnt: string }>(
      `
      SELECT COUNT(*) AS cnt
      FROM submission_attempts
      WHERE assignment_id = $1
        AND student_id = $2
        AND ($3::int IS NULL OR problem_id = $3)
      `,
      [assignmentId, studentId, problemId ?? null]
    );

    const used = parseInt(countRes.rows[0].cnt, 10);
    logger.debug(
      { fn: functionName, assignmentId, studentId, used },
      `Used attempts for assignment ${assignmentId} by student ${studentId}: ${used}`
    );

    const remaining = Math.max(0, maxAttempts - used);
    logger.debug(
      { fn: functionName, assignmentId, studentId, remaining },
      `Remaining attempts calculated: ${remaining}`
    );

    return remaining;
  } catch (error) {
    logger.error(
      { fn: functionName, assignmentId, studentId, error },
      `Error in ${functionName} for assignment ${assignmentId}, student ${studentId}`
    );
    throw error;
  }
}

export async function getSubmissionAttemptCount(
  assignmentId: number,
  studentId: number,
  problemId?: number
): Promise<number> {
  const functionName = "getSubmissionAttemptCount";
  logger.debug(
    { fn: functionName, assignmentId, studentId, problemId },
    `Getting submission attempt count for assignment ${assignmentId} and student ${studentId}`
  );

  try {
    const result = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*) AS cnt
       FROM submission_attempts
       WHERE assignment_id = $1
       AND student_id = $2
       AND ($3::int IS NULL OR problem_id = $3)`,
      [assignmentId, studentId, problemId ?? null]
    );
    
    const count = parseInt(result.rows[0].cnt, 10);
    logger.debug(
      { fn: functionName, assignmentId, studentId, count },
      `Found ${count} submission attempts`
    );
    
    return count;
  } catch (error) {
    logger.error(
      { fn: functionName, assignmentId, studentId, error },
      `Error in ${functionName} for assignment ${assignmentId}, student ${studentId}`
    );
    throw error;
  }
}
