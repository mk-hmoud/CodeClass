// What an export contains: one row per student and problem.
import pool from '../../config/db';
import { notFound } from '../../utils/errors';

export interface Submission {
  submissionId: number;
  student_id: number;
  code: string | null;
  problem: string | null;
  language: string;
  submitted_at: Date;
  score: string | null;
  feedback: string | null;
  name: string;
  email: string;
}

export type ExportRow = Record<string, unknown>;

/** The columns that have another name in the file. */
const FILE_NAMES: Record<string, string> = { student_id: 'studentId', submitted_at: 'timestamp' };

export const getSubmissionsToExport = async (assignmentId: number): Promise<{ title: string; submissions: Submission[] }> => {
  const assignment = await pool.query(`SELECT title FROM assignments WHERE assignment_id = $1`, [assignmentId]);
  if (assignment.rows.length === 0) throw notFound('Assignment not found');
  const { rows } = await pool.query(
    `SELECT s.submission_id AS "submissionId",
            s.student_id,
            s.code,
            p.title AS problem,
            l.name AS language,
            s.submitted_at,
            s.final_score AS score,
            s.feedback,
            COALESCE(NULLIF(CONCAT_WS(' ', u.first_name, u.last_name), ''), u.email) AS name,
            u.email
       FROM current_submissions s
       JOIN students st ON s.student_id = st.student_id
       JOIN users u ON st.user_id = u.user_id
       JOIN languages l ON s.language_id = l.language_id
       LEFT JOIN problems p ON p.problem_id = s.problem_id
      WHERE s.assignment_id = $1
      ORDER BY name, u.email, s.problem_id`,
    [assignmentId]
  );
  return { title: assignment.rows[0].title || 'assignment', submissions: rows };
};

/** The rows with the names the files use: every field, or the chosen ones in
 *  their order. The problem is always there; without it, the rows of a
 *  multi-problem assignment look alike. */
export const exportRows = (submissions: Submission[], includeFields: unknown): ExportRow[] => {
  const rows = submissions.map((s) => Object.fromEntries(Object.entries(s).map(([key, value]) => [FILE_NAMES[key] ?? key, value])));
  if (!Array.isArray(includeFields) || includeFields.length === 0) return rows;
  const chosen = [...new Set(['problem', ...includeFields.map(String)])];
  return rows.map((row) => Object.fromEntries(chosen.filter((field) => field in row).map((field) => [field, row[field]])));
};
