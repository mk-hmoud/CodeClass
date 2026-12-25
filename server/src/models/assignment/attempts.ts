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

  if (maxAttempts === null) {
    return null;
  }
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

  const remaining = Math.max(0, maxAttempts - used);

  return remaining;
}

export async function getSubmissionAttemptCount(
  assignmentId: number,
  studentId: number,
  problemId?: number
): Promise<number> {
  const result = await pool.query<{ cnt: string }>(
    `SELECT COUNT(*) AS cnt
     FROM submission_attempts
     WHERE assignment_id = $1
     AND student_id = $2
     AND ($3::int IS NULL OR problem_id = $3)`,
    [assignmentId, studentId, problemId ?? null]
  );
  
  const count = parseInt(result.rows[0].cnt, 10);
  
  return count;
}
