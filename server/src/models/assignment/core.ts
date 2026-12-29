// Creating, loading, listing and deleting assignments (instructor side).
import pool, { withTransaction } from "../../config/db";
import { AssignmentChanges, NewAssignment } from "../../schemas/assignment";
import { Assignment, AssignmentProblem } from "../../types";
import { conflict, notFound } from "../../utils/errors";
import { ungradedCountSql } from "./access";
import { resolvedTestCasesSql } from "../testCases";

export const createAssignment = async (
  assignment: NewAssignment
): Promise<{ assignmentId: number }> => {
  return withTransaction(async (client) => {
    // Normalise to a problem set. A legacy single-problem payload (just
    // problemId + top-level languages) becomes the one-element case; the
    // assignment row's problem_id stays the primary (first) problem.
    const problemSet = (assignment.problems && assignment.problems.length)
      ? assignment.problems.map((p, i) => ({
          problemId: p.problemId,
          points: p.points ?? assignment.points ?? 100,
          position: p.position ?? i,
          languages: p.languages,
          libraryIds: p.libraryIds ?? [],
        }))
      : [{
          problemId: assignment.problemId!, // newAssignment needs one or the other
          points: assignment.points ?? 100,
          position: 0,
          languages: assignment.languages,
          libraryIds: [],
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
        group_id,
        grade_release_mode,
        labs_only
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
      assignment.groupId ?? null,
      assignment.grade_release_mode || "immediate",
      assignment.labs_only ?? false,
    ]);

    const assignmentId: number = inserted.assignment_id;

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
      }
    }

    // The ordered problem set, plus each problem's own starter code and libraries.
    const apSql = `
      INSERT INTO assignment_problems (assignment_id, problem_id, points, position)
      VALUES ($1,$2,$3,$4)
      ON CONFLICT (assignment_id, problem_id) DO UPDATE
        SET points = EXCLUDED.points, position = EXCLUDED.position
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
      await client.query(apSql, [assignmentId, p.problemId, p.points, p.position]);
      for (let li = 0; li < p.libraryIds.length; li++) {
        await client.query(apLibSql, [assignmentId, p.problemId, p.libraryIds[li], li]);
      }
      if (p.languages?.length) {
        for (const { languageId, initial_code } of p.languages) {
          await client.query(langSql, [assignmentId, p.problemId, languageId, initial_code || null]);
        }
      }
    }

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
    }
    return { assignmentId };
  });
};

/** Rows by the problem they belong to. */
const byProblem = <T extends { problem_id: number }>(rows: T[]): Map<number, T[]> => {
  const groups = new Map<number, T[]>();
  for (const row of rows) {
    const group = groups.get(row.problem_id);
    if (group) group.push(row);
    else groups.set(row.problem_id, [row]);
  }
  return groups;
};

/** An assignment's problems in order, each with its own test cases, files,
 *  starter code and points. A fixed number of queries, however many problems. */
const loadProblems = async (assignmentId: number, groupId: number | null): Promise<AssignmentProblem[]> => {
  const { rows: problems } = await pool.query(
    `SELECT
       ap.problem_id, ap.points, ap.position,
       p.title, p.description,
       COALESCE(p.prerequisites, '')    AS prerequisites,
       COALESCE(p.learning_outcomes,'') AS learning_outcomes,
       COALESCE(p.tags, '')             AS tags,
       p.created_at, p.output_type, p.runtime, p.build_command, p.entrypoint
     FROM assignment_problems ap
     JOIN problems p ON p.problem_id = ap.problem_id
    WHERE ap.assignment_id = $1
    ORDER BY ap.position, ap.problem_id`,
    [assignmentId]
  );
  if (problems.length === 0) return [];
  const ids = problems.map((p) => p.problem_id);

  const [tests, files, languages] = await Promise.all([
    pool.query(
      `SELECT * FROM ${resolvedTestCasesSql('$2')} tc WHERE tc.problem_id = ANY($1::int[]) ORDER BY tc.test_case_id`,
      [ids, groupId]
    ),
    // 'hidden' files (harness, headers used only at build time) stay on the server.
    pool.query(
      `SELECT problem_id, path, content, role FROM problem_files
        WHERE problem_id = ANY($1::int[]) AND role IN ('template','readonly')
        ORDER BY role, path`,
      [ids]
    ),
    // Starter code from before assignments had several problems names none: it
    // belongs to the first.
    pool.query(
      `SELECT COALESCE(alp.problem_id, $2) AS problem_id, l.language_id, l.name, l.version, alp.initial_code
         FROM assignment_languages_pairs alp
         JOIN languages l ON l.language_id = alp.language_id
        WHERE alp.assignment_id = $1
        ORDER BY l.language_id`,
      [assignmentId, ids[0]]
    ),
  ]);
  const testsOf = byProblem(tests.rows);
  const filesOf = byProblem(files.rows);
  const languagesOf = byProblem(languages.rows);

  return problems.map((p) => ({
    points: p.points,
    position: p.position,
    languages: (languagesOf.get(p.problem_id) ?? []).map((l) => ({
      language: { language_id: l.language_id, name: l.name, version: l.version ?? undefined },
      initial_code: l.initial_code ?? undefined,
    })),
    problem: {
      problemId: p.problem_id,
      title: p.title,
      description: p.description,
      prerequisites: p.prerequisites,
      learning_outcomes: p.learning_outcomes,
      tags: p.tags,
      created_at: p.created_at,
      testCases: (testsOf.get(p.problem_id) ?? []).map((t) => ({
        testCaseId: t.test_case_id,
        input: t.input ?? '',
        expectedOutput: t.expected_output ?? '',
        isPublic: t.is_public,
        stdin: t.stdin ?? undefined,
        env: t.env ?? undefined,
        compare: t.compare ?? undefined,
      })),
      outputType: p.output_type ?? 'text',
      runtime: p.runtime ?? 'standard',
      buildCommand: p.build_command ?? undefined,
      entrypoint: p.entrypoint ?? undefined,
      files: (filesOf.get(p.problem_id) ?? []).map(({ path, content, role }) => ({ path, content, role })),
    },
  }));
};

export const getAssignmentById = async (assignmentId: number): Promise<Assignment> => {
  const { rows: [row] } = await pool.query(`SELECT * FROM assignments_with_status WHERE assignment_id = $1`, [assignmentId]);
  const problems = row ? await loadProblems(assignmentId, row.group_id) : [];
  // An assignment whose problems are all gone cannot be shown.
  if (problems.length === 0) throw notFound("Assignment not found");
  const [{ problem, languages }] = problems;

  return {
    assignmentId: row.assignment_id,
    classroomId: row.classroom_id,
    groupId: row.group_id ?? undefined,
    title: row.title ?? problem.title,
    description: row.description ?? problem.description,
    points: row.points ?? undefined,
    grading_method: row.grading_method,
    max_submissions: row.max_submissions ?? undefined,
    assigned_at: row.assigned_at,
    publishDate: row.publish_date ?? undefined,
    dueDate: row.due_date ?? undefined,
    completed: false,
    grade_release_mode: row.grade_release_mode,
    grades_released_at: row.grades_released_at ?? undefined,
    status: row.status,
    labsOnly: row.labs_only,
    // The first problem doubles as the assignment's own.
    problem,
    languages,
    problems,
  };
};

export const updateAssignment = async (assignmentId: number, changes: AssignmentChanges): Promise<void> => {
  // Once students can see it, it must not disappear again.
  const { rowCount } = await pool.query(
    `UPDATE assignments
        SET title = $2, description = $3, due_date = $4, max_submissions = $5, publish_date = COALESCE($6, publish_date),
            labs_only = COALESCE($7, labs_only)
      WHERE assignment_id = $1 AND ($6::timestamptz IS NULL OR publish_date > NOW())`,
    [assignmentId, changes.title, changes.description, changes.due_date, changes.max_submissions, changes.publish_date, changes.labs_only ?? null]
  );
  if (!rowCount) throw conflict('Students can already see this assignment, so its publish time cannot change.');
};

export const deleteAssignment = async (assignmentId: number): Promise<void> => {
  const deleteQuery = `
    DELETE FROM assignments
    WHERE assignment_id = $1
  `;
  await pool.query(deleteQuery, [assignmentId]);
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
      a.assigned_at AS "assignedAt",
      a.publish_date AS "publishDate",
      a.due_date AS "dueDate",
      a.status AS "status",
      a.labs_only AS "labsOnly",
      ${ungradedCountSql} AS "toGrade",
      json_build_object(
        'problemId', p.problem_id,
        'instructorId', p.instructor_id,
        'title', p.title,
        'description', p.description,
        'prerequisites', p.prerequisites,
        'learning_outcomes', p.learning_outcomes,
        'tags', p.tags,
        'created_at', p.created_at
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
  const result = await pool.query(query, [classroomId]);
  return result.rows as Assignment[];
}
