// Creating, loading, listing and deleting assignments (instructor side).
import pool from "../../config/db";
import logger from "../../config/logger";
import { Assignment, AssignmentCreationData, AssignmentProblem, TestCase, AssignmentLanguage } from "../../types";

export const createAssignment = async (
  assignment: AssignmentCreationData
): Promise<{ assignmentId: number }> => {
  const fn = "createAssignment";
  const client = await pool.connect();
  try {
    logger.debug({ fn }, 'Beginning transaction');
    await client.query("BEGIN");

    // Normalise to a problem set. A legacy single-problem payload (just
    // problemId + top-level languages) becomes the one-element case; the
    // assignment row's problem_id stays the primary (first) problem.
    const problemSet = (assignment.problems && assignment.problems.length)
      ? assignment.problems.map((p, i) => ({
          problemId: p.problemId,
          points: p.points ?? assignment.points ?? 100,
          position: p.position ?? i,
          languages: p.languages,
          // A problem can link several helper-code libraries; accept the new
          // libraryIds[] and fall back to the legacy single libraryId.
          libraryIds: p.libraryIds ?? (p.libraryId != null ? [p.libraryId] : []),
        }))
      : [{
          problemId: assignment.problemId,
          points: assignment.points ?? 100,
          position: 0,
          languages: assignment.languages,
          libraryIds: assignment.libraryId != null ? [assignment.libraryId] : [],
        }];
    const primaryProblemId = problemSet[0].problemId;

    const insertSql = `
      INSERT INTO assignments (
        classroom_id,
        title,
        description,
        points,
        grading_method,
        max_submissions,
        publish_date,
        due_date,
        library_id,
        group_id,
        grade_release_mode
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      RETURNING assignment_id, title, description
    `;
    const {
      rows: [inserted],
    } = await client.query(insertSql, [
      assignment.classroomId,
      assignment.title || null,
      assignment.description || null,
      assignment.points ?? null,
      assignment.grading_method,
      assignment.max_submissions ?? null,
      assignment.publish_date || null,
      assignment.due_date || null,
      assignment.libraryId ?? null,
      assignment.groupId ?? null,
      assignment.grade_release_mode || "immediate",
    ]);

    const assignmentId: number = inserted.assignment_id;
    logger.info({ fn, assignmentId }, `Inserted assignment ${assignmentId}`);

    if (!inserted.title || !inserted.description) {
      const { rows: problemRows } = await client.query(
        `SELECT title, description FROM problems WHERE problem_id = $1`,
        [primaryProblemId]
      );
      if (problemRows.length) {
        const pb = problemRows[0];
        await client.query(
          `UPDATE assignments
             SET title       = COALESCE($1, title),
                 description = COALESCE($2, description)
           WHERE assignment_id = $3`,
          [
            inserted.title || pb.title,
            inserted.description || pb.description,
            assignmentId,
          ]
        );
        logger.debug({ fn, assignmentId }, 'Backfilled title/description from problem');
      }
    }

    // The ordered problem set, plus each problem's own starter code.
    const apSql = `
      INSERT INTO assignment_problems (assignment_id, problem_id, points, position, library_id)
      VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (assignment_id, problem_id) DO UPDATE
        SET points = EXCLUDED.points, position = EXCLUDED.position, library_id = EXCLUDED.library_id
    `;
    const langSql = `
      INSERT INTO assignment_languages_pairs
        (assignment_id, problem_id, language_id, initial_code)
      VALUES ($1,$2,$3,$4)
    `;
    const apLibSql = `
      INSERT INTO assignment_problem_libraries
        (assignment_id, problem_id, library_id, position)
      VALUES ($1,$2,$3,$4)
      ON CONFLICT (assignment_id, problem_id, library_id) DO UPDATE SET position = EXCLUDED.position
    `;
    for (const p of problemSet) {
      // ap.library_id keeps the first library for the legacy fallback path; the
      // full ordered set lives in assignment_problem_libraries.
      await client.query(apSql, [assignmentId, p.problemId, p.points, p.position, p.libraryIds[0] ?? null]);
      // Replace this problem's library set (idempotent on re-run/upsert).
      await client.query(
        `DELETE FROM assignment_problem_libraries WHERE assignment_id = $1 AND problem_id = $2`,
        [assignmentId, p.problemId]
      );
      for (let li = 0; li < p.libraryIds.length; li++) {
        await client.query(apLibSql, [assignmentId, p.problemId, p.libraryIds[li], li]);
      }
      if (p.languages?.length) {
        for (const { languageId, initial_code } of p.languages) {
          await client.query(langSql, [assignmentId, p.problemId, languageId, initial_code || null]);
        }
      }
    }
    logger.debug({ fn, assignmentId, problemCount: problemSet.length }, 'Inserted problem set + languages');

    if (assignment.groupId && assignment.testCaseOverrides?.length) {
      const overrideSql = `
        INSERT INTO group_test_case_overrides (test_case_id, group_id, input, expected_output)
        VALUES ($1,$2,$3,$4)
        ON CONFLICT (test_case_id, group_id) DO UPDATE
          SET input = EXCLUDED.input, expected_output = EXCLUDED.expected_output
      `;
      for (const override of assignment.testCaseOverrides) {
        await client.query(overrideSql, [
          override.testCaseId,
          assignment.groupId,
          override.input ?? null,
          override.expectedOutput ?? null,
        ]);
      }
      logger.debug({ fn, assignmentId }, 'Inserted test case overrides');
    }

    await client.query("COMMIT");
    logger.info({ fn, assignmentId }, 'Transaction committed');
    return { assignmentId };
  } catch (err) {
    await client.query("ROLLBACK");
    logger.error({ fn, err }, 'Rolled back transaction due to error');
    throw err;
  } finally {
    client.release();
  }
};

/** A problem's test cases within an assignment (group override + schema lib
 *  resolved the same way the primary-problem query does). */
const loadProblemTestCases = async (problemId: number, groupId: number | null): Promise<TestCase[]> => {
  const { rows } = await pool.query(
    `SELECT
       tc.test_case_id                                   AS "testCaseId",
       COALESCE(gto.input, sl.setup_sql, tc.input, '')   AS "input",
       COALESCE(gto.expected_output, tc.expected_output, '') AS "expectedOutput",
       tc.is_public                                      AS "isPublic",
       tc.stdin                                          AS "stdin",
       tc.env                                            AS "env",
       tc.compare                                        AS "compare"
     FROM problem_test_cases tc
     LEFT JOIN group_test_case_overrides gto
       ON gto.test_case_id = tc.test_case_id AND gto.group_id = $2
     LEFT JOIN schema_libraries sl
       ON sl.schema_library_id = tc.schema_library_id
     WHERE tc.problem_id = $1
     ORDER BY tc.test_case_id`,
    [problemId, groupId]
  );
  return rows.map((r: any) => ({
    testCaseId: r.testCaseId,
    input: r.input ?? undefined,
    expectedOutput: r.expectedOutput,
    isPublic: r.isPublic,
    stdin: r.stdin ?? undefined,
    env: r.env ?? undefined,
    compare: r.compare ?? undefined,
  }));
};

/** A systems problem's student-visible files (hidden files excluded). */
const loadProblemFiles = async (problemId: number) => {
  const { rows } = await pool.query(
    `SELECT path, content, role FROM problem_files
       WHERE problem_id = $1 AND role IN ('template','readonly')
       ORDER BY role, path`,
    [problemId]
  );
  return rows.map((f: any) => ({ path: f.path, content: f.content, role: f.role }));
};

/** A problem's starter code within an assignment. */
const loadProblemLanguages = async (assignmentId: number, problemId: number): Promise<AssignmentLanguage[]> => {
  const { rows } = await pool.query(
    `SELECT l.language_id, l.name, l.version, alp.initial_code
       FROM assignment_languages_pairs alp
       JOIN languages l ON alp.language_id = l.language_id
      WHERE alp.assignment_id = $1 AND alp.problem_id = $2
      ORDER BY l.language_id`,
    [assignmentId, problemId]
  );
  return rows.map((r: any) => ({
    language: { language_id: r.language_id, name: r.name, version: r.version ?? undefined },
    initial_code: r.initial_code ?? undefined,
  }));
};

export const getAssignmentById = async (
  assignmentId: number
): Promise<Assignment> => {
  const fn = "getAssignmentById";
  try {
    logger.info({ fn, assignmentId }, `Fetching assignment ${assignmentId}`);
    const assignmentQuery = `
      SELECT
       a.assignment_id,
       a.classroom_id,
       pp.problem_id,
       a.group_id,
       COALESCE(a.title, p.title)           AS assignment_title,
       COALESCE(a.description, p.description) AS assignment_description,
       a.points,
       a.grading_method,
       a.max_submissions,
       a.assigned_at,
       a.publish_date,
       a.due_date,
       a.status,
       p.title           AS problem_title,
       p.description     AS problem_description,
        COALESCE(p.prerequisites, '')   AS prerequisites,
        COALESCE(p.learning_outcomes,'') AS learning_outcomes,
        COALESCE(p.tags, '')            AS tags,
        p.created_at AS problem_created_at,
        p.output_type AS "problemOutputType",
        p.runtime AS "problemRuntime",
        p.build_command AS "buildCommand",
        p.entrypoint AS "entrypoint"
      FROM assignments_with_status a
      JOIN LATERAL (
        SELECT ap.problem_id
          FROM assignment_problems ap
         WHERE ap.assignment_id = a.assignment_id
         ORDER BY ap.position, ap.problem_id
         LIMIT 1
      ) pp ON TRUE
      JOIN problems p
        ON p.problem_id = pp.problem_id
      WHERE a.assignment_id = $1
    `;

    const resA = await pool.query(assignmentQuery, [assignmentId]);
    if (resA.rowCount === 0) {
      logger.warn({ fn, assignmentId }, `Assignment ${assignmentId} not found`);
      throw new Error("Assignment not found");
    }
    const row = resA.rows[0];

    const languageQuery = `
      SELECT
        l.language_id,
        l.name,
        l.version,
        alp.initial_code
      FROM assignment_languages_pairs alp
      JOIN languages l
        ON alp.language_id = l.language_id
      WHERE alp.assignment_id = $1
        AND (alp.problem_id = $2 OR alp.problem_id IS NULL)
      ORDER BY l.language_id
    `;
    const resL = await pool.query(languageQuery, [assignmentId, row.problem_id]);
    const languages: AssignmentLanguage[] = resL.rows.map(r => ({
      language: {
        language_id: r.language_id,
        name: r.name,
        version: r.version ?? undefined
      },
      initial_code: r.initial_code ?? undefined
    }));

    const testCaseQuery = `
      SELECT
        tc.test_case_id                            AS "testCaseId",
        COALESCE(gto.input, sl.setup_sql, tc.input, '') AS "input",
        COALESCE(gto.expected_output, tc.expected_output, '') AS "expectedOutput",
        tc.is_public                                AS "isPublic",
        tc.stdin                                    AS "stdin",
        tc.env                                      AS "env",
        tc.compare                                  AS "compare"
      FROM problem_test_cases tc
      LEFT JOIN group_test_case_overrides gto
        ON gto.test_case_id = tc.test_case_id AND gto.group_id = $2
      LEFT JOIN schema_libraries sl
        ON sl.schema_library_id = tc.schema_library_id
      WHERE tc.problem_id = $1
      ORDER BY tc.test_case_id
    `;
    const resT = await pool.query(testCaseQuery, [row.problem_id, row.group_id]);
    const testCases: TestCase[] = resT.rows.map(r => ({
      testCaseId: r.testCaseId,
      input: r.input ?? undefined,
      expectedOutput: r.expectedOutput,
      isPublic: r.isPublic,
      stdin: r.stdin ?? undefined,
      env: r.env ?? undefined,
      compare: r.compare ?? undefined,
    }));

    // Systems problems: the editable + provided files the student sees. 'hidden'
    // files (harness, headers used only at build time) are deliberately excluded.
    const filesRes = await pool.query(
      `SELECT path, content, role FROM problem_files
         WHERE problem_id = $1 AND role IN ('template','readonly')
         ORDER BY role, path`,
      [row.problem_id]
    );
    const files = filesRes.rows.map(f => ({ path: f.path, content: f.content, role: f.role }));

    // The full ordered problem set. Each problem carries its own test cases,
    // files, starter code and per-assignment points. problems[0] is the primary
    // problem (same one exposed as `assignment.problem`).
    const apRes = await pool.query(
      `SELECT
         ap.problem_id, ap.points, ap.position,
         p.title, p.description,
         COALESCE(p.prerequisites, '')    AS prerequisites,
         COALESCE(p.learning_outcomes,'') AS learning_outcomes,
         COALESCE(p.tags, '')             AS tags,
         p.created_at,
         p.output_type   AS "outputType",
         p.runtime,
         p.build_command AS "buildCommand",
         p.entrypoint
       FROM assignment_problems ap
       JOIN problems p ON p.problem_id = ap.problem_id
      WHERE ap.assignment_id = $1
      ORDER BY ap.position, ap.problem_id`,
      [assignmentId]
    );
    const problems: AssignmentProblem[] = [];
    for (const pr of apRes.rows) {
      problems.push({
        points: pr.points,
        position: pr.position,
        languages: await loadProblemLanguages(assignmentId, pr.problem_id),
        problem: {
          problemId: pr.problem_id,
          title: pr.title,
          description: pr.description,
          prerequisites: pr.prerequisites ?? undefined,
          learning_outcomes: pr.learning_outcomes ?? undefined,
          tags: pr.tags ?? undefined,
          created_at: new Date(pr.created_at),
          testCases: await loadProblemTestCases(pr.problem_id, row.group_id),
          outputType: pr.outputType ?? 'text',
          runtime: pr.runtime ?? 'standard',
          buildCommand: pr.buildCommand ?? undefined,
          entrypoint: pr.entrypoint ?? undefined,
          files: await loadProblemFiles(pr.problem_id),
        },
      });
    }

    const assignment: Assignment = {
      assignmentId: row.assignment_id,
      classroomId: row.classroom_id,
      title: row.assignment_title,
      description: row.assignment_description,
      points: row.points ?? undefined,
      grading_method: row.grading_method as "Manual" | "Automatic" | "Hybrid",
      max_submissions: row.max_submissions?? undefined,
      assigned_at: new Date(row.assigned_at),
      publish_date: row.publish_date ? new Date(row.publish_date) : undefined,
      due_date: row.due_date ? new Date(row.due_date) : undefined,
      languages,
      problems,
      completed: false,
      status:       row.status as "not_published"|"active"|"expired",

      problem: {
        problemId: row.problem_id,
        title: row.problem_title,
        description: row.problem_description,
        prerequisites: row.prerequisites ?? undefined,
        learning_outcomes: row.learning_outcomes ?? undefined,
        tags: row.tags ?? undefined,
        created_at: new Date(row.problem_created_at),
        testCases: testCases,
        outputType: row.problemOutputType ?? 'text',
        runtime: row.problemRuntime ?? 'standard',
        buildCommand: row.buildCommand ?? undefined,
        entrypoint: row.entrypoint ?? undefined,
        files,
      }
    };

    logger.info({ fn, assignmentId }, `Fetched assignment ${assignmentId} successfully`);
    return assignment;
  } catch (err) {
    logger.error({ fn, assignmentId, err }, 'Error fetching assignment by id');
    throw err;
  }
};

export const deleteAssignment = async (assignmentId: number): Promise<void> => {
  const functionName = "deleteAssignment";
  try {
    logger.info({ fn: functionName, assignmentId }, `Deleting assignment with ID: ${assignmentId}.`);
    const deleteQuery = `
      DELETE FROM assignments
      WHERE assignment_id = $1
    `;
    await pool.query(deleteQuery, [assignmentId]);
    logger.info({ fn: functionName, assignmentId }, 'Assignment deleted successfully.');
  } catch (error) {
    logger.error({ fn: functionName, assignmentId, error }, 'Error deleting assignment');
    throw error;
  }
};

export async function getAssignmentsForClassroom(classroomId: number): Promise<Assignment[]> {
  const query = `
    SELECT 
      a.assignment_id AS "assignmentId",
      a.classroom_id AS "classroomId",
      pp.problem_id AS "problemId",
      a.title,
      a.description,
      a.points,
      a.grading_method AS "gradingMethod",
      a.max_submissions AS "submissionAttempts",
      to_char(a.assigned_at, 'YYYY-MM-DD"T"HH24:MI:SSZ') AS "assignedAt",
      to_char(a.publish_date, 'YYYY-MM-DD"T"HH24:MI:SSZ') AS "publishDate",
      to_char(a.due_date, 'YYYY-MM-DD"T"HH24:MI:SSZ') AS "dueDate",
      a.status AS "status",
      json_build_object(
        'problemId', p.problem_id,
        'instructorId', p.instructor_id,
        'title', p.title,
        'description', p.description,
        'prerequisites', p.prerequisites,
        'learning_outcomes', p.learning_outcomes,
        'tags', p.tags,
        'created_at', p.created_at,
        'testCases', (
           SELECT COALESCE(json_agg(
             json_build_object(
               'testCaseId', ptc.test_case_id,
               'input', COALESCE(psl.setup_sql, ptc.input),
               'expectedOutput', ptc.expected_output,
               'isPublic', ptc.is_public
             )
           ), '[]'::json)
           FROM problem_test_cases ptc
           LEFT JOIN schema_libraries psl
             ON psl.schema_library_id = ptc.schema_library_id
           WHERE ptc.problem_id = p.problem_id
        )
      ) AS problem,
      (
        SELECT COALESCE(json_agg(
          json_build_object(
            'pairId', alp.pair_id,
            'assignmentId', alp.assignment_id,
            'languageId', alp.language_id,
            'initial_code', alp.initial_code,
            'name', l.name,
            'version', l.version
          )
        ), '[]'::json)
        FROM assignment_languages_pairs alp
        JOIN languages l ON alp.language_id = l.language_id
        WHERE alp.assignment_id = a.assignment_id
      ) AS languages
    FROM assignments_with_status a
    JOIN LATERAL (
      SELECT ap.problem_id
        FROM assignment_problems ap
       WHERE ap.assignment_id = a.assignment_id
       ORDER BY ap.position, ap.problem_id
       LIMIT 1
    ) pp ON TRUE
    JOIN problems p ON p.problem_id = pp.problem_id
    WHERE a.classroom_id = $1;
  `;
  try {
    const result = await pool.query(query, [classroomId]);
    return result.rows as Assignment[];
  } catch (error) {
    console.error("Error fetching assignments for classroom:", error);
    throw error;
  }
}

export const getAssignments = async (instructorId: number): Promise<Assignment[]> => {
  const functionName = 'getAssignments';
  try {
    logger.info({ fn: functionName, instructorId }, `Fetching assignments for instructor ID: ${instructorId}`);
    const query = `
      SELECT 
        a.assignment_id AS id,
        a.title,
        a.description,
        to_char(a.created_at, 'YYYY-MM-DD"T"HH24:MI:SSZ') AS created_at,
        to_char(a.updated_at, 'YYYY-MM-DD"T"HH24:MI:SSZ') AS updated_at,
        a.status AS status,
        json_build_object(
          'points', am.points,
          'prerequisites', am.prerequisites,
          'learning_outcomes', am.learning_outcomes,
          'tags', am.tags
        ) AS metadata,
        json_build_object(
          'grading_method', ac.grading_method,
          'max_submissions', ac.max_submissions
        ) AS config,
        (
          SELECT json_agg(
            json_build_object(
              'language_id', l.language_id,
              'name', l.name,
              'version', l.version,
              'initial_code', alp.initial_code
            )
          )
          FROM assignment_languages_pairs alp
          JOIN languages l ON alp.language_id = l.language_id
          WHERE alp.assignment_id = a.assignment_id
        ) AS languages,
        (
          SELECT json_agg(
            json_build_object(
              'test_case_id', atc.test_case_id,
              'input', atc.input,
              'expected_output', atc.expected_output,
              'is_public', atc.is_public
            )
          )
          FROM assignment_test_cases atc
          WHERE atc.assignment_id = a.assignment_id
        ) AS test_cases
      FROM assignments_with_status a
      LEFT JOIN assignment_metadata am ON a.assignment_id = am.assignment_id
      LEFT JOIN assignment_config ac ON a.assignment_id = ac.assignment_id
      JOIN instructor_assignments ia ON a.assignment_id = ia.assignment_id
      WHERE ia.instructor_id = $1
      ORDER BY a.created_at DESC;
    `;
    const result = await pool.query(query, [instructorId]);
    return result.rows as Assignment[];
  } catch (error) {
    logger.error({ fn: functionName, instructorId, error }, 'Error fetching assignments for instructor');
    throw error;
  }
};
