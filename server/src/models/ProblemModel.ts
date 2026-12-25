import pool from "../config/db";
import logger from "../config/logger";
import { Problem, ProblemCreationData } from "../types";
import { TestCase } from "../types";


export const createProblem = async (
  data: ProblemCreationData
): Promise<{ problemId: number }> => {
  const functionName = "createProblem";
  const client = await pool.connect();
  try {
    logger.info({ functionName }, "Beginning transaction for problem creation.");
    await client.query("BEGIN");

    const insertProblemQuery = `
      INSERT INTO problems (instructor_id, title, description, prerequisites, learning_outcomes, tags, output_type, runtime, build_command, entrypoint)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING problem_id
    `;
    const result = await client.query(insertProblemQuery, [
      data.instructorId,
      data.title,
      data.description,
      data.prerequisites || null,
      data.learning_outcomes || null,
      data.tags || null,
      data.outputType || 'text',
      data.runtime || 'standard',
      data.buildCommand || null,
      data.entrypoint || null,
    ]);
    const problemId: number = result.rows[0].problem_id;
    logger.info({ functionName, problemId }, `Inserted problem with ID: ${problemId}`);

    if (data.files && data.files.length > 0) {
      for (const f of data.files) {
        await client.query(
          `INSERT INTO problem_files (problem_id, path, content, role) VALUES ($1, $2, $3, $4)`,
          [problemId, f.path, f.content ?? '', f.role || 'template']
        );
      }
      logger.info({ functionName, problemId, fileCount: data.files.length }, `Inserted ${data.files.length} problem file(s)`);
    }

    if (data.testCases && data.testCases.length > 0) {
      const insertTestCaseQuery = `
        INSERT INTO problem_test_cases (problem_id, input, expected_output, is_public, schema_library_id, stdin, env, compare)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `;
      for (const tc of data.testCases) {
        await client.query(insertTestCaseQuery, [
          problemId,
          tc.input || null,
          tc.expectedOutput ?? null,
          tc.isPublic !== undefined ? tc.isPublic : false,
          tc.schemaLibraryId ?? null,
          tc.stdin ?? null,
          tc.env ? JSON.stringify(tc.env) : null,
          tc.compare || 'exact',
        ]);
      }
      logger.info(
        { functionName, problemId, testCaseCount: data.testCases.length },
        `Inserted ${data.testCases.length} test case(s) for problem ID: ${problemId}`
      );
    }

    await client.query("COMMIT");
    return { problemId };
  } catch (error) {
    await client.query("ROLLBACK");
    logger.error(
      { functionName, error },
      `Transaction rolled back due to error: ${error}`
    );
    throw error;
  } finally {
    client.release();
  }
};

export const getProblemById = async (
  problemId: number
): Promise<Problem | null> => {
  const functionName = "getProblemById";
  try {
    const query = `SELECT * FROM problems WHERE problem_id = $1`;
    const result = await pool.query(query, [problemId]);
    if (result.rows.length === 0) return null;
    const row = result.rows[0];
    const problem: Problem = {
      problemId: row.problem_id,
      instructorId: row.instructor_id,
      title: row.title,
      description: row.description,
      prerequisites: row.prerequisites,
      learning_outcomes: row.learning_outcomes,
      tags: row.tags,
      created_at: row.created_at,
      testCases: [],
      outputType: row.output_type,
    };

    const testCasesQuery = `
      SELECT * FROM problem_test_cases
      WHERE problem_id = $1
      ORDER BY test_case_id ASC
    `;
    const testCasesResult = await pool.query(testCasesQuery, [problemId]);
    problem.testCases = testCasesResult.rows.map((tc: any) => ({
      testCaseId: tc.testCase_id,
      input: tc.input,
      expectedOutput: tc.expected_output,
      isPublic: tc.is_public,
      schemaLibraryId: tc.schema_library_id,
    }));

    logger.info({ functionName, problemId }, `Fetched problem with ID: ${problemId}`);
    return problem;
  } catch (error) {
    logger.error({ functionName, problemId, error }, `Error fetching problem: ${error}`);
    throw error;
  }
};

export const getProblemsByInstructor = async (
  instructorId: number
): Promise<Problem[]> => {
  const functionName = "getProblemsByInstructor";
  try {
    const query = `
      SELECT 
        p.*,
        COALESCE(
          json_agg(
            json_build_object(
              'testCaseId', tc.test_case_id,
              'input', tc.input,
              'expectedOutput', tc.expected_output,
              'isPublic', tc.is_public,
              'schemaLibraryId', tc.schema_library_id
            )
          ) FILTER (WHERE tc.test_case_id IS NOT NULL),
          '[]'
        ) as testCases,
        (
          SELECT COALESCE(json_agg(i.collection_id), '[]')
            FROM problem_collection_items i
           WHERE i.problem_id = p.problem_id
        ) as collection_ids
      FROM problems p
      LEFT JOIN problem_test_cases tc ON p.problem_id = tc.problem_id
      WHERE p.instructor_id = $1
      GROUP BY p.problem_id
      ORDER BY p.created_at DESC
    `;
    const result = await pool.query(query, [instructorId]);
    logger.info(
      { functionName, instructorId, count: result.rows.length },
      `Fetched ${result.rows.length} problems for instructor ID: ${instructorId}`
    );
    return result.rows.map((row: any) => ({
      problemId: row.problem_id,
      instructorId: row.instructor_id,
      title: row.title,
      description: row.description,
      prerequisites: row.prerequisites,
      learning_outcomes: row.learning_outcomes,
      tags: row.tags,
      created_at: row.created_at,
      testCases: row.testcases,
      outputType: row.output_type,
      runtime: row.runtime,
      collectionIds: row.collection_ids ?? [],
    }));
  } catch (error) {
    logger.error({ functionName, instructorId, error }, `Error fetching problems: ${error}`);
    throw error;
  }
};

export const updateProblem = async (
  problemId: number,
  data: ProblemCreationData
): Promise<Problem> => {
  const functionName = "updateProblem";
  try {
    const query = `
      UPDATE
        problems
      SET
        title = $1,
        description = $2,
        prerequisites = $3,
        learning_outcomes = $4,
        tags = $5,
        output_type = $6
      WHERE
        problem_id = $7 RETURNING *`;
    const result = await pool.query(query, [
      data.title,
      data.description,
      data.prerequisites,
      data.learning_outcomes,
      data.tags,
      data.outputType || 'text',
      problemId,
    ]);
    return result.rows[0];
  } catch (error) {
    logger.error({ functionName, problemId, error }, `Error updating problem: ${error}`);
    throw error;
  }
};

export const deleteProblem = async (problemId: number): Promise<void> => {
  const functionName = "deleteProblem";
  try {
    const query = `DELETE FROM problems WHERE problem_id = $1`;
    await pool.query(query, [problemId]);
    logger.info({ functionName, problemId }, `Deleted problem with ID: ${problemId}`);
  } catch (error) {
    logger.error({ functionName, problemId, error }, `Error deleting problem: ${error}`);
    throw error;
  }
};

export const getAssignmentTestCases = async (
  assignmentId: number,
  problemId?: number
): Promise<TestCase[]> => {
  // A test case's setup SQL can come from a reusable schema_libraries row
  // (live reference, like assignments.library_id) instead of its own inline
  // `input` -- a group override still wins over either, same as before.
  //
  // The test cases belong to the problem being submitted: when problemId is
  // given use it, else fall back to the assignment's primary problem (so
  // single-problem assignments keep working unchanged).
  const sql = `
    SELECT tc.test_case_id   AS "testCaseId",
           COALESCE(gto.input, sl.setup_sql, tc.input, '') AS input,
           COALESCE(gto.expected_output, tc.expected_output, '') AS "expectedOutput",
           tc.is_public      AS "isPublic"
    FROM assignments a
    JOIN problem_test_cases tc
      ON tc.problem_id = COALESCE($2, (
        SELECT ap.problem_id FROM assignment_problems ap
         WHERE ap.assignment_id = a.assignment_id
         ORDER BY ap.position, ap.problem_id LIMIT 1
      ))
    LEFT JOIN group_test_case_overrides gto
      ON gto.test_case_id = tc.test_case_id AND gto.group_id = a.group_id
    LEFT JOIN schema_libraries sl
      ON sl.schema_library_id = tc.schema_library_id
    WHERE a.assignment_id = $1
    ORDER BY tc.test_case_id
  `;
  const { rows } = await pool.query(sql, [assignmentId, problemId ?? null]);
  return rows;
};

export const getProblemOutputTypeForAssignment = async (
  assignmentId: number,
  problemId?: number
): Promise<'text' | 'image'> => {
  const sql = `
    SELECT p.output_type AS "outputType"
    FROM assignments a
    JOIN problems p ON p.problem_id = COALESCE($2, (
      SELECT ap.problem_id FROM assignment_problems ap
       WHERE ap.assignment_id = a.assignment_id
       ORDER BY ap.position, ap.problem_id LIMIT 1
    ))
    WHERE a.assignment_id = $1
  `;
  const { rows } = await pool.query(sql, [assignmentId, problemId ?? null]);
  return (rows[0]?.outputType as 'text' | 'image') ?? 'text';
};

export const getProblemOwnerInstructorId = async (problemId: number): Promise<number | null> => {
  const { rows } = await pool.query(`SELECT instructor_id FROM problems WHERE problem_id = $1`, [problemId]);
  return rows[0]?.instructor_id ?? null;
};

/** Whether every one of these problems exists and belongs to this instructor. */
export const instructorOwnsProblems = async (instructorId: number, problemIds: unknown[]): Promise<boolean> => {
  const ids = [...new Set(problemIds.map(Number))];
  if (ids.some((id) => !Number.isInteger(id))) return false;
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM problems WHERE instructor_id = $1 AND problem_id = ANY($2::int[])`,
    [instructorId, ids]
  );
  return rows[0].n === ids.length;
};
