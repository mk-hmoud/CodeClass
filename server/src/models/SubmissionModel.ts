import pool from "../config/db";
import logger from "../config/logger";
import type { PoolClient } from "pg";
import { FullSubmission, JudgeStatus, JudgeVerdict, TestCase, TestResult } from "../types";


export interface CreateSubmissionArgs {
  studentId: number;
  assignmentId: number;
  /** The specific problem within the assignment this submission is for. */
  problemId: number;
  language: string;
  code: string;
  /** Systems problems: the student's files, stored with the submission. */
  files?: { path: string; content: string }[];
}

/** Thrown by createSubmission when the student is out of attempts. The limit is
 *  enforced here, inside the same transaction that records the attempt, so two
 *  concurrent submits cannot both slip past a separate pre-check. */
export class AttemptLimitReachedError extends Error {
  constructor() {
    super("Maximum submission attempts reached for this assignment");
    this.name = "AttemptLimitReachedError";
  }
}

export class UnsupportedLanguageError extends Error {
  constructor() {
    super("Unsupported language");
    this.name = "UnsupportedLanguageError";
  }
}

export const createSubmission = async ({
    studentId,
    assignmentId,
    problemId,
    language,
    code,
    files = [],
  }: CreateSubmissionArgs): Promise<number> => {
    const functionName = "createSubmission";
    logger.debug(
      { fn: functionName, studentId, assignmentId, language },
      `Attempting to create submission for student ${studentId}, assignment ${assignmentId}, language ${language}.`
    );
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const langQueryResult = await client.query(
        `SELECT language_id FROM languages WHERE name = $1`,
        [language]
      );
      if (langQueryResult.rowCount === 0) {
        throw new UnsupportedLanguageError();
      }
      const languageId = langQueryResult.rows[0].language_id;

      // Serialise concurrent submits by the same student for the same PROBLEM
      // so the attempt-limit check and the attempt insert are atomic -- a
      // double-click or a second tab would otherwise both read "1 left" and
      // both insert. Keyed on (studentId, problemId) so submitting a different
      // problem in the same assignment does not block. Released at COMMIT/ROLLBACK.
      await client.query(`SELECT pg_advisory_xact_lock($1, $2)`, [studentId, problemId]);

      const limitRes = await client.query<{ max_submissions: number | null }>(
        `SELECT max_submissions FROM assignments WHERE assignment_id = $1`,
        [assignmentId]
      );
      const maxSubmissions = limitRes.rows[0]?.max_submissions ?? null;
      if (maxSubmissions !== null) {
        // The attempt budget is per problem.
        const used = await client.query<{ cnt: string }>(
          `SELECT COUNT(*) AS cnt FROM submission_attempts
             WHERE student_id = $1 AND assignment_id = $2 AND problem_id = $3`,
          [studentId, assignmentId, problemId]
        );
        if (parseInt(used.rows[0].cnt, 10) >= maxSubmissions) {
          throw new AttemptLimitReachedError();
        }
      }

      // Earlier failed tries are of no more use. A graded submission stays, with
      // its score, until this one has been graded: a compile error or a judge
      // failure must not cost the student work they already had (see
      // claimSubmissionForFinalize and the current_submissions view).
      await client.query(
        `DELETE FROM submissions
          WHERE student_id = $1 AND assignment_id = $2 AND problem_id = $3 AND status = 'error'`,
        [studentId, assignmentId, problemId]
      );

      const insertRes = await client.query<{ submission_id: number }>(
        `INSERT INTO submissions (student_id, assignment_id, problem_id, language_id, code, status)
         VALUES ($1,$2,$3,$4,$5,'queued')
         RETURNING submission_id`,
        [studentId, assignmentId, problemId, languageId, code]
      );
      const submissionId = insertRes.rows[0].submission_id;

      // The attempt is tied to this submission so a compile error can later
      // remove exactly this row (see JudgeController getSubmitStatus).
      await client.query(
        `INSERT INTO submission_attempts (student_id, assignment_id, problem_id, submission_id)
         VALUES ($1, $2, $3, $4)`,
        [studentId, assignmentId, problemId, submissionId]
      );

      for (const f of files) {
        await client.query(
          `INSERT INTO submission_files (submission_id, path, content) VALUES ($1, $2, $3)`,
          [submissionId, f.path, f.content]
        );
      }

      await client.query("COMMIT");
      logger.debug(
        { fn: functionName, submissionId, studentId, assignmentId },
        `New submission ${submissionId} created with attempt recorded`
      );
      return submissionId;
    } catch (error) {
      await client.query("ROLLBACK");
      if (!(error instanceof AttemptLimitReachedError)) {
        logger.error(
          { fn: functionName, studentId, assignmentId, error },
          `Error creating submission for student ${studentId}, assignment ${assignmentId}: ${error}`
        );
      }
      throw error;
    } finally {
      client.release();
    }
  };


/**
 * Removes the attempt recorded for a submission that turned out to be a compile
 * error, so a typo does not burn one of the student's limited attempts.
 * Idempotent: keyed on submission_id, so repeated status polls delete nothing
 * after the first. Runtime errors and failed tests still count -- the code ran.
 */
export const uncountAttemptForSubmission = async (submissionId: number): Promise<void> => {
  const functionName = "uncountAttemptForSubmission";
  try {
    const res = await pool.query(
      `DELETE FROM submission_attempts WHERE submission_id = $1`,
      [submissionId]
    );
    if ((res.rowCount ?? 0) > 0) {
      logger.debug({ fn: functionName, submissionId }, `Un-counted attempt for compile-error submission ${submissionId}`);
    }
  } catch (error) {
    logger.error({ fn: functionName, submissionId, error }, `Error un-counting attempt for submission ${submissionId}`);
  }
};

/** Undoes createSubmission for a submission that never reached the judge: the
 *  row and its attempt go, and any earlier graded submission still stands. */
export const discardSubmission = async (submissionId: number): Promise<void> => {
  await pool.query(`DELETE FROM submission_attempts WHERE submission_id = $1`, [submissionId]);
  await pool.query(`DELETE FROM submissions WHERE submission_id = $1`, [submissionId]);
};

/** The student a submission belongs to, or null if it does not exist (a
 *  resubmit deletes the previous one). */
export async function getSubmissionStudentId(
  submissionId: number
): Promise<number | null> {
  const { rows } = await pool.query<{ student_id: number }>(
    `SELECT student_id FROM submissions WHERE submission_id = $1`,
    [submissionId]
  );
  return rows[0]?.student_id ?? null;
}

/** The instructor whose classroom a submission belongs to, or null if the
 *  submission does not exist. */
export async function getSubmissionOwnerInstructorId(
  submissionId: number
): Promise<number | null> {
  const { rows } = await pool.query<{ instructor_id: number }>(
    `SELECT c.instructor_id
       FROM submissions s
       JOIN assignments a ON a.assignment_id = s.assignment_id
       JOIN classrooms c ON c.classroom_id = a.classroom_id
      WHERE s.submission_id = $1`,
    [submissionId]
  );
  return rows[0]?.instructor_id ?? null;
}

/** For submissions that failed before the reason was stored. */
export const NOT_GRADED_MESSAGE =
  "This submission could not be graded, for example because it did not compile. Please submit again.";

export async function getSubmissionsByAssignment(
  assignmentId: number,
  studentId?: number,
  problemId?: number
): Promise<FullSubmission[]> {
  const fn = "getSubmissionsByAssignment";
  logger.debug(
    { fn, assignmentId, studentId, problemId },
    `Fetching submissions for assignment ${assignmentId}`
  );
  
  const client = await pool.connect();
  try {
    const { rows: aExists } = await client.query(
      `SELECT 1 FROM assignments WHERE assignment_id = $1`,
      [assignmentId]
    );
    if (aExists.length === 0) {
      throw new Error(`Assignment with ID ${assignmentId} not found`);
    }

    // Test cases for EVERY problem in the assignment, not just the first. A
    // multi-problem assignment has submissions against several problems, and
    // submission_results reference each problem's own test_case_ids (globally
    // unique), so the map has to span the whole problem set or non-first
    // problems' results lose their input/expected/public flag. output_type is
    // carried per test case so image detection is per-problem too. Values are the
    // ones the judge used: a lab group's own variant first.
    const { rows: testCaseRows } = await client.query(
      `SELECT tc.test_case_id, tc.is_public, p.output_type,
              COALESCE(gto.input, sl.setup_sql, tc.input) AS input,
              COALESCE(gto.expected_output, tc.expected_output) AS expected_output
         FROM assignment_problems ap
         JOIN assignments a         ON a.assignment_id = ap.assignment_id
         JOIN problem_test_cases tc ON tc.problem_id = ap.problem_id
         JOIN problems p            ON p.problem_id  = ap.problem_id
         LEFT JOIN group_test_case_overrides gto
           ON gto.test_case_id = tc.test_case_id AND gto.group_id = a.group_id
         LEFT JOIN schema_libraries sl ON sl.schema_library_id = tc.schema_library_id
        WHERE ap.assignment_id = $1`,
      [assignmentId]
    );

    const testCasesMap = new Map<number, TestCase & { outputType?: string }>();
    for (const tc of testCaseRows) {
      testCasesMap.set(tc.test_case_id, {
        testCaseId: tc.test_case_id,
        input: tc.input,
        expectedOutput: tc.expected_output,
        isPublic: tc.is_public,
        outputType: tc.output_type
      });
    }
    
    // Built up positionally so the optional student/problem filters stay in sync
    // with their $N placeholders. The problem filter also matches legacy NULL
    // problem_id rows: those only exist on single-problem assignments (one
    // problem, so no cross-problem leak), while every multi-problem submission
    // carries its problem_id and is scoped exactly.
    const params: (number)[] = [assignmentId];
    let whereClause = `WHERE s.assignment_id = $1`;
    if (studentId !== undefined) {
      params.push(studentId);
      whereClause += ` AND s.student_id = $${params.length}`;
    }
    if (problemId !== undefined) {
      params.push(problemId);
      whereClause += ` AND (s.problem_id = $${params.length} OR s.problem_id IS NULL)`;
    }

    const { rows: subs } = await client.query(
      `
      SELECT
        s.submission_id,
        s.student_id,
        s.assignment_id,
        s.language_id,
        s.code,
        s.submitted_at,
        s.passed_tests,
        s.total_tests,
        s.grading_status,
        s.auto_score,
        s.manual_score,
        s.final_score,
        s.status,
        s.feedback,
        s.error_kind,
        s.error_message,
        ap.problem_id,
        ap.points     AS problem_points,
        p.title       AS problem_title,
        l.name        AS language_name,
        u.first_name  AS "firstName",
        u.last_name   AS "lastName"
      FROM current_submissions s
      -- Old rows without a problem_id belong to the assignment's only problem.
      LEFT JOIN LATERAL (
        SELECT problem_id, points FROM assignment_problems
         WHERE assignment_id = s.assignment_id AND (problem_id = s.problem_id OR s.problem_id IS NULL)
         ORDER BY position LIMIT 1
      ) ap ON true
      LEFT JOIN problems  p ON p.problem_id  = ap.problem_id
      LEFT JOIN languages l ON l.language_id = s.language_id
      JOIN students st ON s.student_id = st.student_id
      JOIN users    u  ON st.user_id    = u.user_id
      ${whereClause}
      ORDER BY s.submitted_at DESC
      `,
      params
    );

    const submissionIds = subs.map(r => r.submission_id);
    if (submissionIds.length === 0) return [];
    
    const { rows: resultsRows } = await client.query(
      `SELECT submission_id, test_case_id, passed,
        actual_output, execution_time_ms, memory_usage_kb, error_message
      FROM submission_results
      WHERE submission_id = ANY($1)`,
      [submissionIds]
    );
    
    const { rows: fileRows } = await client.query(
      `SELECT submission_id, path, content
         FROM submission_files WHERE submission_id = ANY($1) ORDER BY path`,
      [submissionIds]
    );
    const filesMap = new Map<number, { path: string; content: string }[]>();
    for (const f of fileRows) {
      const files = filesMap.get(f.submission_id) ?? [];
      files.push({ path: f.path, content: f.content });
      filesMap.set(f.submission_id, files);
    }

    const verdictMap = new Map<number, JudgeVerdict>();
    
    const submissionResultsMap = new Map<number, any[]>();
    for (const r of resultsRows) {
      const arr = submissionResultsMap.get(r.submission_id) ?? [];
      arr.push(r);
      submissionResultsMap.set(r.submission_id, arr);
    }
    
    for (const sub of subs) {
      const submissionResults = submissionResultsMap.get(sub.submission_id) || [];
      const testResults: TestResult[] = submissionResults.map(r => {
        const testCase = testCasesMap.get(r.test_case_id);
        
        return {
          testCaseId: r.test_case_id,
          input: testCase?.input ? [testCase.input] : [],
          actual: r.actual_output || undefined,
          expectedOutput: testCase?.expectedOutput,
          executionTime: r.execution_time_ms || undefined,
          // submission_results only stores a `passed` boolean -- there's no
          // column for the judge's original 'produced'/'no_output' status, so
          // it has to be reconstructed here. `passed` is always false for image
          // results (their status is never literally "passed"), so without this
          // branch every image result reconstructs as 'failed' and the
          // instructor's view never renders the produced image, no matter how
          // the run actually went.
          status: testCase?.outputType === 'image'
            ? (r.actual_output ? 'produced' : 'no_output')
            : (r.passed ? 'passed' : (r.error_message ? 'error' : 'failed')),
          errorMessage: r.error_message || undefined,
          isPublic: testCase?.isPublic
        };
      });
      
      let status: JudgeStatus;
      if (sub.status === 'pending' || sub.status === 'queued' || sub.status === 'running') {
        status = 'pending';
      } else if (sub.status === 'error') {
        status = sub.error_kind ?? 'system_error';
      } else {
        status = 'completed';
      }
      
      const passedTests = submissionResults.filter(r => r.passed).length;
      const totalTests = submissionResults.length;
      const privateResults = submissionResults.filter(r => {
        const testCase = testCasesMap.get(r.test_case_id);
        return testCase && !testCase.isPublic;
      });
      const privatePassedTests = privateResults.filter(r => r.passed).length;
      
      const verdict: JudgeVerdict = {
        status,
        testResults,
        metrics: {
          passedTests,
          totalTests,
          averageRuntime: submissionResults.reduce((sum, r) => sum + (r.execution_time_ms || 0), 0) / 
                           (submissionResults.length || 1),
          memoryUsage: Math.max(...submissionResults.map(r => r.memory_usage_kb || 0), 0),
          privatePassedTests,
          privateTestsTotal: privateResults.length
        }
      };
      
      if (status === 'compile_error' || status === 'system_error') {
        const message = sub.error_message ?? NOT_GRADED_MESSAGE;
        verdict.error = {
          errorType: status === 'compile_error' ? 'COMPILATION_FAILED' : 'JUDGE_ERROR',
          errorMessage: message,
          fullError: message,
        };
      }
      
      verdictMap.set(sub.submission_id, verdict);
    }

    return subs.map(row => ({
      submissionId: row.submission_id,
      studentId: row.student_id,
      studentName: `${row.firstName} ${row.lastName}`,
      assignmentId: row.assignment_id,
      problemId: row.problem_id ?? undefined,
      problemTitle: row.problem_title ?? undefined,
      problemPoints: row.problem_points != null ? Number(row.problem_points) : undefined,
      languageId: row.language_id,
      languageName: row.language_name ?? undefined,
      code: row.code,
      files: filesMap.get(row.submission_id),
      submittedAt: row.submitted_at.toISOString(),
      passedTests: row.passed_tests,
      totalTests: row.total_tests,
      gradingStatus: row.grading_status,
      autoScore: row.auto_score !== null ? Number(row.auto_score) : null,
      manualScore: row.manual_score !== null ? Number(row.manual_score) : null,
      finalScore: row.final_score !== null ? Number(row.final_score) : null,
      feedback: row.feedback ?? undefined,
      verdict: verdictMap.get(row.submission_id) || { status: 'pending' },
    }));
  } catch (err) {
    logger.error(
      { fn, assignmentId, error: err },
      `Error fetching submissions: ${err}`
    );
    throw err;
  } finally {
    client.release();
  }
}

/** Submissions not yet judged, newest window only (see the finalizer). */
export async function getUnfinishedSubmissions(
  withinHours: number,
  limit: number
): Promise<{ submissionId: number; ageSeconds: number }[]> {
  const { rows } = await pool.query(
    `SELECT submission_id, EXTRACT(EPOCH FROM (NOW() - submitted_at))::int AS age
       FROM submissions
      WHERE status IN ('queued', 'running')
        AND submitted_at > NOW() - make_interval(hours => $1)
      ORDER BY submission_id
      LIMIT $2`,
    [withinHours, limit]
  );
  return rows.map((r) => ({ submissionId: r.submission_id, ageSeconds: r.age }));
}

export interface FinalizeInput {
  testResults: TestResult[];
  counts: { passedTests: number | null; totalTests: number | null };
  /** Set when the submission could not be graded. */
  error?: { kind: "compile_error" | "system_error"; message: string };
  /** Scores the submission, inside the same transaction. */
  grade?: (client: PoolClient) => Promise<void>;
}

/**
 * Moves a submission out of queued/running into its final status and stores
 * its per-test results and score, in one transaction, so a graded submission
 * always has a score. The status guard is the claim: of any number of
 * concurrent callers (status polls, the background finalizer) exactly one gets
 * the row back. Returns false when it is already final or no longer exists.
 *
 * A graded submission replaces the student's earlier ones for that problem; a
 * failed one leaves them alone.
 *
 * If the results cannot be stored (bad data from the judge), the submission is
 * still graded without them: leaving the row queued would only repeat the same
 * failure. If that fails too the row stays queued, and the sweep tries again.
 */
export async function claimSubmissionForFinalize(
  submissionId: number,
  { testResults, counts, error, grade }: FinalizeInput
): Promise<boolean> {
  const fn = "claimSubmissionForFinalize";

  const attempt = async (withResults: boolean): Promise<boolean> => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const claimed = await client.query(
        `UPDATE submissions
            SET status = $2, passed_tests = $3, total_tests = $4, error_kind = $5, error_message = $6
          WHERE submission_id = $1 AND status IN ('queued', 'running')`,
        [submissionId, error ? "error" : "completed", counts.passedTests, counts.totalTests, error?.kind ?? null, error?.message ?? null]
      );
      if (claimed.rowCount === 0) {
        await client.query("ROLLBACK");
        return false;
      }
      if (withResults && testResults.length > 0) {
        await client.query(
          `INSERT INTO submission_results
             (submission_id, test_case_id, passed, actual_output, execution_time_ms, memory_usage_kb, error_message)
           SELECT * FROM UNNEST ($1::integer[], $2::integer[], $3::boolean[], $4::text[], $5::integer[], $6::integer[], $7::text[])
           ON CONFLICT (submission_id, test_case_id) DO NOTHING`,
          [
            testResults.map(() => submissionId),
            testResults.map((r) => r.testCaseId ?? 0),
            testResults.map((r) => r.status === "passed"),
            testResults.map((r) => r.actual ?? null),
            testResults.map((r) => (typeof r.executionTime === "number" ? Math.round(r.executionTime) : null)),
            testResults.map(() => null),
            testResults.map((r) => r.errorMessage ?? null),
          ]
        );
      }
      if (!error) {
        await grade?.(client);
        await client.query(
          `DELETE FROM submissions old USING submissions new
            WHERE new.submission_id = $1
              AND old.submission_id < new.submission_id
              AND old.student_id = new.student_id
              AND old.assignment_id = new.assignment_id
              AND old.problem_id IS NOT DISTINCT FROM new.problem_id`,
          [submissionId]
        );
      }
      await client.query("COMMIT");
      return true;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  };

  try {
    return await attempt(true);
  } catch (err) {
    logger.error({ fn, submissionId, err }, `Storing results for submission ${submissionId} failed; finalizing without them`);
    return attempt(false);
  }
}

/** Final state of a submission, for answering a status poll after the judge's
 *  verdict has expired from Redis. */
export async function getSubmissionOutcome(
  submissionId: number
): Promise<{
  status: string;
  passedTests: number | null;
  totalTests: number | null;
  errorKind: "compile_error" | "system_error" | null;
  errorMessage: string | null;
} | null> {
  const { rows } = await pool.query(
    `SELECT status, passed_tests, total_tests, error_kind, error_message FROM submissions WHERE submission_id = $1`,
    [submissionId]
  );
  if (!rows[0]) return null;
  return {
    status: rows[0].status,
    passedTests: rows[0].passed_tests,
    totalTests: rows[0].total_tests,
    errorKind: rows[0].error_kind,
    errorMessage: rows[0].error_message,
  };
}
