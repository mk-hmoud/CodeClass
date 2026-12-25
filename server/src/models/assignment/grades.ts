// Grade release.
import pool from "../../config/db";

export const getAssignmentReleaseInfo = async (
  assignmentId: number
): Promise<{
  grading_method: string;
  grade_release_mode: string;
  due_date: Date | null;
  grades_released_at: Date | null;
} | null> => {
  const { rows } = await pool.query(
    `SELECT grading_method, grade_release_mode, due_date, grades_released_at
     FROM assignments WHERE assignment_id = $1`,
    [assignmentId]
  );
  return rows[0] ?? null;
};

export const releaseGrades = async (
  assignmentId: number
): Promise<{ assignmentId: number; grades_released_at: Date } | null> => {
  const { rows } = await pool.query(
    `UPDATE assignments
     SET grades_released_at = NOW()
     WHERE assignment_id = $1 AND grade_release_mode = 'manual'
     RETURNING assignment_id, grades_released_at`,
    [assignmentId]
  );
  if (rows.length === 0) return null;
  return { assignmentId: rows[0].assignment_id, grades_released_at: rows[0].grades_released_at };
};
