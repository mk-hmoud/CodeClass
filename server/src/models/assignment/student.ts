// An assignment as a student sees it: projections, lists, progress and deadlines.
import pool from "../../config/db";
import logger from "../../config/logger";
import { Assignment } from "../../types";
import { isGradeVisible } from "../../utils/gradeVisibility";
import { studentVisibleAssignmentSql, canStudentAccessAssignment, getAssignmentOwnerInstructorId } from "./access";
import { getAssignmentById } from "./core";

export const ASSIGNMENT_NOT_ACCESSIBLE = "Assignment not found";

/**
 * The exact projection a student is allowed to see: private test cases removed
 * from every problem, and instructor-only fields stripped. Mutates and returns
 * the assignment. Shared by the student fetch and the instructor "preview as
 * student" fetch so both are guaranteed identical.
 */
export const toStudentProjection = (a: Assignment): Assignment => {
  a.problem.testCases = a.problem.testCases.filter((tc) => tc.isPublic);
  if (a.problems) {
    for (const ap of a.problems) {
      ap.problem.testCases = ap.problem.testCases.filter((tc) => tc.isPublic);
    }
  }
  delete (a as any).grading_method;
  delete (a as any).assigned_at;
  return a;
};

export const getAssignmentForStudent = async (
  assignmentId: number,
  studentId: number
): Promise<Assignment> => {
  const fn = "getAssignmentForStudent";
  try {
    logger.info({ fn, assignmentId, studentId }, `Loading assignment ${assignmentId} for student view`);

    // Enforced here rather than only in the controller so a future caller
    // cannot reach an assignment belonging to another group or classroom.
    if (!(await canStudentAccessAssignment(assignmentId, studentId))) {
      logger.warn({ fn, assignmentId, studentId }, `Student ${studentId} denied access to assignment ${assignmentId}`);
      throw new Error(ASSIGNMENT_NOT_ACCESSIBLE);
    }

    const a = toStudentProjection(await getAssignmentById(assignmentId));
    logger.info({ fn, assignmentId }, `Returning assignment ${assignmentId} to student`);
    return a;
  } catch (err) {
    logger.error({ fn, assignmentId, err }, 'Error in getAssignmentForStudent');
    throw err;
  }
};

/**
 * The same student projection, but authorized by the instructor OWNING the
 * assignment's classroom instead of by enrollment -- for "preview as student".
 */
export const getAssignmentPreviewForInstructor = async (
  assignmentId: number,
  instructorId: number
): Promise<Assignment> => {
  const fn = "getAssignmentPreviewForInstructor";
  const ownerId = await getAssignmentOwnerInstructorId(assignmentId);
  if (ownerId === null || ownerId !== instructorId) {
    logger.warn({ fn, assignmentId, instructorId, ownerId }, `Instructor ${instructorId} may not preview assignment ${assignmentId}`);
    throw new Error(ASSIGNMENT_NOT_ACCESSIBLE);
  }
  return toStudentProjection(await getAssignmentById(assignmentId));
};

export async function getAssignmentsForStudentClassroom(
  classroomId: number,
  studentId: number
): Promise<Assignment[]> {
  const fn = "getAssignmentsForStudentClassroom";
  try {
    logger.info({ fn, classroomId, studentId }, `Fetching assignments for student ${studentId} in classroom ${classroomId}`);

    const query = `
      SELECT 
        a.assignment_id           AS "assignmentId",
        a.classroom_id            AS "classroomId",
        pp.problem_id             AS "problemId",
        a.title,
        a.description,
        a.points,
        a.grading_method          AS "gradingMethod",
        a.max_submissions         AS "submissionAttempts",
        to_char(a.assigned_at,    'YYYY-MM-DD"T"HH24:MI:SSZ') AS "assignedAt",
        to_char(a.publish_date,   'YYYY-MM-DD"T"HH24:MI:SSZ') AS "publishDate",
        to_char(a.due_date,       'YYYY-MM-DD"T"HH24:MI:SSZ') AS "dueDate",
        a.status                  AS "status",
        a.grade_release_mode      AS "gradeReleaseMode",
        a.grades_released_at      AS "gradesReleasedAt",

        EXISTS (
          SELECT 1 
            FROM submission_attempts sa
           WHERE sa.assignment_id = a.assignment_id
             AND sa.student_id    = $2
        )                          AS "submitted",

        -- The assignment score is the sum of the student's per-problem scores
        -- (one retained submission per problem, each already scaled to that
        -- problem's points), not just the latest submission. NULL when the
        -- student has no graded submission yet, so "not attempted" stays
        -- distinct from a genuine zero.
        (
          SELECT SUM(s.final_score)
            FROM submissions s
           WHERE s.assignment_id = a.assignment_id
             AND s.student_id    = $2
             AND s.final_score IS NOT NULL
        )                          AS "finalScore",

        -- Progress across the problem set: how many problems the assignment has,
        -- and how many this student has submitted at least once. A legacy
        -- single-problem submission with a NULL problem_id is mapped to the
        -- assignment's one problem so it still counts.
        (
          SELECT COUNT(*) FROM assignment_problems ap
           WHERE ap.assignment_id = a.assignment_id
        )                          AS "problemCount",
        (
          SELECT COUNT(DISTINCT COALESCE(s.problem_id, (
                   SELECT ap2.problem_id FROM assignment_problems ap2
                    WHERE ap2.assignment_id = a.assignment_id
                    ORDER BY ap2.position, ap2.problem_id LIMIT 1
                 )))
            FROM submissions s
           WHERE s.assignment_id = a.assignment_id
             AND s.student_id    = $2
        )                          AS "submittedProblemCount",

        json_build_object(
          'problemId',     p.problem_id,
          'instructorId',  p.instructor_id,
          'title',         p.title,
          'description',   p.description,
          'prerequisites', p.prerequisites,
          'learning_outcomes', p.learning_outcomes,
          'tags',          p.tags,
          'created_at',    p.created_at,
          'testCases', (
            SELECT COALESCE(json_agg(
              json_build_object(
                'testCaseId',     ptc.test_case_id,
                'input',          ptc.input,
                'expectedOutput', ptc.expected_output,
                'isPublic',       ptc.is_public
              )
            ), '[]'::json)
            FROM problem_test_cases ptc
           WHERE ptc.problem_id = p.problem_id
             AND ptc.is_public
          )
        )                          AS problem,

        (
          SELECT COALESCE(json_agg(
            json_build_object(
              'pairId',      alp.pair_id,
              'assignmentId',alp.assignment_id,
              'languageId',  alp.language_id,
              'initial_code',alp.initial_code,
              'name',        l.name,
              'version',     l.version
            )
          ), '[]'::json)
          FROM assignment_languages_pairs alp
          JOIN languages l ON l.language_id = alp.language_id
         WHERE alp.assignment_id = a.assignment_id
        )                          AS languages

      FROM assignments_with_status a
      JOIN LATERAL (
        SELECT ap.problem_id
          FROM assignment_problems ap
         WHERE ap.assignment_id = a.assignment_id
         ORDER BY ap.position, ap.problem_id
         LIMIT 1
      ) pp ON TRUE
      JOIN problems p ON p.problem_id = pp.problem_id
     WHERE a.classroom_id = $1
       AND ${studentVisibleAssignmentSql("$2")};
    `;

    logger.debug({ fn, classroomId, studentId }, `Executing assignments query for classroom ${classroomId}`);
    const result = await pool.query(query, [classroomId, studentId]);
    logger.info(
      { fn, classroomId, studentId, count: result.rowCount },
      `Found ${result.rowCount} assignments for student ${studentId}`
    );

    return result.rows.map((row: any) => {
      const visible = isGradeVisible({
        grading_method: row.gradingMethod,
        grade_release_mode: row.gradeReleaseMode,
        due_date: row.dueDate,
        grades_released_at: row.gradesReleasedAt,
      });
      return {
        ...row,
        finalScore: visible ? row.finalScore : null,
      };
    }) as Assignment[];
  } catch (error) {
    console.error("Error fetching assignments:", error);
    throw error;
  }
}

/** One problem's progress for a student within an assignment. Scores are the
 *  raw stored values -- the controller release-gates them before responding. */
export interface StudentProblemProgressRow {
  problemId: number;
  submitted: boolean;
  passedTests: number | null;
  totalTests: number | null;
  gradingStatus: 'pending' | 'system graded' | 'graded' | null;
  finalScore: number | null;
  autoScore: number | null;
  attemptsUsed: number;
  maxSubmissions: number | null;
}

/**
 * Per-problem progress for one student across an assignment's whole problem set.
 * One row per problem (ordered by position), joined to the student's single
 * retained submission for that problem (submissions are delete-and-replaced per
 * (student, assignment, problem), so there is at most one). A legacy NULL
 * problem_id submission/attempt is mapped to the assignment's primary problem,
 * matching getAssignmentsForStudentClassroom's submittedProblemCount logic.
 */
export async function getStudentAssignmentProgress(
  assignmentId: number,
  studentId: number
): Promise<StudentProblemProgressRow[]> {
  const fn = "getStudentAssignmentProgress";
  logger.info({ fn, assignmentId, studentId }, `Fetching per-problem progress for student ${studentId}`);

  const primaryPidSql = `(
    SELECT ap2.problem_id FROM assignment_problems ap2
     WHERE ap2.assignment_id = ap.assignment_id
     ORDER BY ap2.position, ap2.problem_id LIMIT 1
  )`;

  try {
    const { rows } = await pool.query(
      `
      SELECT
        ap.problem_id                       AS "problemId",
        (s.submission_id IS NOT NULL)       AS "submitted",
        s.passed_tests                      AS "passedTests",
        s.total_tests                       AS "totalTests",
        s.grading_status                    AS "gradingStatus",
        s.final_score                       AS "finalScore",
        s.auto_score                        AS "autoScore",
        (
          SELECT COUNT(*) FROM submission_attempts sa
           WHERE sa.assignment_id = ap.assignment_id
             AND sa.student_id    = $2
             AND COALESCE(sa.problem_id, ${primaryPidSql}) = ap.problem_id
        )                                   AS "attemptsUsed",
        a.max_submissions                   AS "maxSubmissions"
      FROM assignment_problems ap
      JOIN assignments a ON a.assignment_id = ap.assignment_id
      LEFT JOIN submissions s
        ON s.assignment_id = ap.assignment_id
       AND s.student_id    = $2
       AND COALESCE(s.problem_id, ${primaryPidSql}) = ap.problem_id
      WHERE ap.assignment_id = $1
      ORDER BY ap.position, ap.problem_id
      `,
      [assignmentId, studentId]
    );

    return rows.map((r) => ({
      problemId: r.problemId,
      submitted: r.submitted === true,
      passedTests: r.passedTests === null ? null : Number(r.passedTests),
      totalTests: r.totalTests === null ? null : Number(r.totalTests),
      gradingStatus: r.gradingStatus ?? null,
      finalScore: r.finalScore === null ? null : Number(r.finalScore),
      autoScore: r.autoScore === null ? null : Number(r.autoScore),
      attemptsUsed: Number(r.attemptsUsed) || 0,
      maxSubmissions: r.maxSubmissions === null ? null : Number(r.maxSubmissions),
    }));
  } catch (error) {
    logger.error({ fn, assignmentId, studentId, error }, `Error in ${fn}`);
    throw error;
  }
}

export const getUpcomingDeadlines = async (
  studentId: number,
  hours: number = 24
): Promise<any[]> => {
  const fn = "getUpcomingDeadlines";
  try {
    logger.info(
      { fn, studentId, hours },
      `Getting assignments with deadlines within ${hours}h for student ${studentId}`
    )

    const now = new Date();
    const threshold = new Date(now);
    threshold.setHours(threshold.getHours() + hours);

    const query = `
      SELECT
        a.assignment_id,
        a.title,
        a.due_date,
        a.points,
        a.max_submissions,
        c.classroom_name AS course
      FROM assignments a
      JOIN classrooms c
        ON a.classroom_id = c.classroom_id
      JOIN classroom_enrollments ce
        ON c.classroom_id = ce.classroom_id
      WHERE
        ce.student_id = $1
        AND ${studentVisibleAssignmentSql("$1")}
        AND a.due_date > $2
        AND a.due_date <= $3
        AND NOT EXISTS (
          SELECT 1
          FROM submission_attempts sa
          WHERE
            sa.student_id = $1
            AND sa.assignment_id = a.assignment_id
        )
      ORDER BY a.due_date ASC
    `;

    const result = await pool.query(query, [
      studentId,
      now,
      threshold,
    ]);

    const upcoming = result.rows.map((row) => ({
      id:         row.assignment_id,
      title:      row.title,
      course:     row.course,
      dueDate:    row.due_date,
      status:     "Not Started",
      points:     row.points,
    }));

    logger.info(
      { fn, studentId, hours, count: upcoming.length },
      `Found ${upcoming.length} upcoming assignments`
    );
    return upcoming;
  } catch (err: any) {
    logger.error({ fn, studentId, hours, err }, 'Error getting upcoming deadlines');
    throw err;
  }
};
