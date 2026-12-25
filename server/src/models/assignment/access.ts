// Who may see or use an assignment, and which problem / runtime a request targets.
import pool from "../../config/db";
import logger from "../../config/logger";
import { AssignmentCreationData } from "../../types";
import { instructorOwnsProblems } from "../ProblemModel";

/**
 * The "primary" problem of an assignment aliased `a`: the first problem by
 * position. assignments.problem_id (the old single-problem pointer) was removed
 * -- the primary is now derived from assignment_problems. Use this subquery
 * wherever the former `a.problem_id` was read.
 */
const PRIMARY_PROBLEM_ID_SQL = `(
  SELECT ap.problem_id
    FROM assignment_problems ap
   WHERE ap.assignment_id = a.assignment_id
   ORDER BY ap.position, ap.problem_id
   LIMIT 1
)`;

/**
 * How many of an assignment's (aliased `a`) problems the student has submitted.
 * Submissions that could not be graded do not count: the student has to send
 * them again. A legacy submission with no problem_id counts for the primary
 * problem.
 */
export const submittedProblemCountSql = (studentParam: string): string => `(
  SELECT COUNT(DISTINCT COALESCE(s.problem_id, ${PRIMARY_PROBLEM_ID_SQL}))
    FROM submissions s
   WHERE s.assignment_id = a.assignment_id
     AND s.student_id = ${studentParam}
     AND s.status <> 'error'
)`;

/** Whether the student has submitted every problem of an assignment aliased `a`. */
export const assignmentCompletedSql = (studentParam: string): string => `(
  ${submittedProblemCountSql(studentParam)} >= GREATEST(1, (
    SELECT COUNT(*) FROM assignment_problems ap WHERE ap.assignment_id = a.assignment_id
  ))
)`;

/**
 * What a student is allowed to see of an assignment aliased `a`: it has
 * published, and it is either ungrouped or scoped to that student's own lab
 * group. `studentParam` is the placeholder holding the student id ("$1", "$2").
 *
 * One fragment rather than four copies: the list, the classroom totals, the
 * deadline feed and every by-id path all need the same rule, and the group half
 * previously lived only in the list -- so the list hid other groups' variants
 * while fetching one by id, submitting to it, or reading the deadline feed
 * returned it anyway. That is the leak per-group assignments exist to prevent.
 */
export const studentVisibleAssignmentSql = (studentParam: string): string => `
  (a.publish_date IS NULL OR a.publish_date <= NOW())
  AND (
    a.group_id IS NULL
    OR a.group_id = (
      SELECT lge.group_id
        FROM lab_group_enrollments lge
       WHERE lge.classroom_id = a.classroom_id
         AND lge.student_id = ${studentParam}
    )
  )
`;

/**
 * Whether this student may read or submit to this assignment: enrolled in its
 * classroom, and the assignment passes studentVisibleAssignmentSql.
 */
export const canStudentAccessAssignment = async (
  assignmentId: number,
  studentId: number
): Promise<boolean> => {
  const fn = "canStudentAccessAssignment";
  try {
    const { rowCount } = await pool.query(
      `SELECT 1
         FROM assignments a
         JOIN classroom_enrollments ce
           ON ce.classroom_id = a.classroom_id
          AND ce.student_id = $2
        WHERE a.assignment_id = $1
          AND ${studentVisibleAssignmentSql("$2")}`,
      [assignmentId, studentId]
    );
    return (rowCount ?? 0) > 0;
  } catch (error) {
    logger.error({ fn, assignmentId, studentId, error }, `Error checking assignment access: ${error}`);
    throw error;
  }
};

/** Whether the assignment's class has been archived. Students can still read
 *  their work there, but not submit. */
export const isAssignmentArchived = async (assignmentId: number): Promise<boolean> => {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM assignments a JOIN classrooms c ON c.classroom_id = a.classroom_id
      WHERE a.assignment_id = $1 AND c.status = 'archived'`,
    [assignmentId]
  );
  return (rowCount ?? 0) > 0;
};

export const getAssignmentOwnerInstructorId = async (
  assignmentId: number
): Promise<number | null> => {
  const fn = "getAssignmentOwnerInstructorId";
  try {
    const { rows } = await pool.query(
      `SELECT c.instructor_id
       FROM assignments a
       JOIN classrooms c ON a.classroom_id = c.classroom_id
       WHERE a.assignment_id = $1`,
      [assignmentId]
    );
    return rows[0]?.instructor_id ?? null;
  } catch (error) {
    logger.error({ fn, assignmentId, error }, `Error fetching assignment owner: ${error}`);
    throw error;
  }
};

export async function getAssignmentRuntime(
  assignmentId: number,
  problemId?: number
): Promise<{ problemId: number; runtime: string } | null> {
  const { rows } = await pool.query(
    `SELECT p.problem_id AS "problemId", p.runtime
       FROM assignments a JOIN problems p ON p.problem_id = COALESCE($2, ${PRIMARY_PROBLEM_ID_SQL})
      WHERE a.assignment_id = $1`,
    [assignmentId, problemId ?? null]
  );
  return rows[0] ?? null;
}

/**
 * Resolve the problem a student is acting on within an assignment, and verify
 * it is actually part of that assignment. Returns the assignment's primary
 * problem when none is given (single-problem assignments / older clients).
 * Throws when a problemId is supplied that is not in the assignment -- which is
 * what stops a student submitting against an arbitrary problem id.
 */
export async function resolveAssignmentProblemId(
  assignmentId: number,
  problemId?: number | null
): Promise<number> {
  if (problemId == null) {
    const { rows } = await pool.query(
      `SELECT ap.problem_id
         FROM assignment_problems ap
        WHERE ap.assignment_id = $1
        ORDER BY ap.position, ap.problem_id
        LIMIT 1`,
      [assignmentId]
    );
    if (!rows[0]) throw new Error("Assignment not found");
    return rows[0].problem_id as number;
  }
  const { rowCount } = await pool.query(
    `SELECT 1 FROM assignment_problems WHERE assignment_id = $1 AND problem_id = $2`,
    [assignmentId, problemId]
  );
  if (!rowCount) throw new Error("Problem is not part of this assignment");
  return problemId;
}

/**
 * Whether everything a new assignment refers to belongs to this instructor: the
 * classroom, its lab group, the problems, the helper-code libraries, and the
 * test cases being overridden for the group.
 */
export async function ownsAssignmentParts(instructorId: number, data: AssignmentCreationData): Promise<boolean> {
  const classroomId = Number(data.classroomId);
  if (!Number.isInteger(classroomId)) return false;
  const count = async (sql: string, params: unknown[]): Promise<number> =>
    (await pool.query(sql, params)).rows[0].n;

  if (!(await count(`SELECT count(*)::int AS n FROM classrooms WHERE classroom_id = $1 AND instructor_id = $2`, [classroomId, instructorId]))) {
    return false;
  }
  if (data.groupId != null &&
      !(await count(`SELECT count(*)::int AS n FROM lab_groups WHERE group_id = $1 AND classroom_id = $2`, [data.groupId, classroomId]))) {
    return false;
  }

  const problems = data.problems?.length ? data.problems : [{ problemId: data.problemId }];
  if (!(await instructorOwnsProblems(instructorId, problems.map((p) => p.problemId)))) return false;

  const libraryIds = [...new Set(
    [data.libraryId, ...(data.problems ?? []).flatMap((p) => [p.libraryId, ...(p.libraryIds ?? [])])]
      .filter((id) => id != null)
      .map(Number)
  )];
  if (libraryIds.length > 0 &&
      (await count(`SELECT count(*)::int AS n FROM libraries WHERE instructor_id = $1 AND library_id = ANY($2::int[])`, [instructorId, libraryIds])) !== libraryIds.length) {
    return false;
  }

  const overridden = [...new Set((data.testCaseOverrides ?? []).map((o) => Number(o.testCaseId)))];
  return overridden.length === 0 ||
    (await count(
      `SELECT count(*)::int AS n FROM problem_test_cases tc JOIN problems p USING (problem_id)
        WHERE p.instructor_id = $1 AND tc.test_case_id = ANY($2::int[])`,
      [instructorId, overridden]
    )) === overridden.length;
}
