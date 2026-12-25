import pool, { withTransaction } from "../config/db";
import { notFound } from "../utils/errors";
import { NewQuiz, QuizEdit } from "../schemas/quiz";

export const createQuiz = async (
  classroomId: number,
  instructorId: number,
  quizData: Omit<NewQuiz, 'classroomId'>
): Promise<{ quizId: number }> => {
  return withTransaction(async (client) => {
    const insertQuizSql = `
      INSERT INTO quizzes (
        classroom_id,
        instructor_id,
        title,
        description,
        time_limit_minutes,
        start_date,
        end_date,
        shuffle_problems,
        is_published
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING quiz_id;
    `;
    const quizResult = await client.query(insertQuizSql, [
      classroomId,
      instructorId,
      quizData.title,
      quizData.description,
      quizData.time_limit_minutes,
      quizData.startDate,
      quizData.endDate,
      quizData.shuffleProblems,
      false,
    ]);

    const quizId = quizResult.rows[0].quiz_id;

    const insertProblemSql = `
      INSERT INTO quiz_problems (quiz_id, problem_id, points, problem_order)
      VALUES ($1, $2, $3, $4);
    `;
    for (const problem of quizData.problems) {
      await client.query(insertProblemSql, [
        quizId,
        problem.problemId,
        problem.points,
        problem.problemOrder,
      ]);
    }
    return { quizId };
  });
};

export const getQuizzesByClassroom = async (classroomId: number) => {
  const sql = `
    SELECT
      q.quiz_id        AS "quizId",
      q.title,
      q.description,
      q.time_limit_minutes,
      q.start_date     AS "startDate",
      q.end_date       AS "endDate",
      q.shuffle_problems AS "shuffleProblems",
      q.is_published   AS "isPublished",
      q.created_at     AS "createdAt",
      COUNT(qp.quiz_problem_id)::int AS "problemCount"
    FROM quizzes q
    LEFT JOIN quiz_problems qp ON qp.quiz_id = q.quiz_id
    WHERE q.classroom_id = $1
    GROUP BY q.quiz_id
    ORDER BY q.created_at DESC;
  `;
  const result = await pool.query(sql, [classroomId]);
  return result.rows;
};

export const getQuizById = async (quizId: number) => {
  const quizSql = `
    SELECT
      q.quiz_id        AS "quizId",
      q.classroom_id   AS "classroomId",
      q.instructor_id  AS "instructorId",
      q.title,
      q.description,
      q.time_limit_minutes,
      q.start_date     AS "startDate",
      q.end_date       AS "endDate",
      q.shuffle_problems AS "shuffleProblems",
      q.is_published   AS "isPublished",
      q.created_at     AS "createdAt"
    FROM quizzes q
    WHERE q.quiz_id = $1;
  `;
  const quizResult = await pool.query(quizSql, [quizId]);
  if (quizResult.rowCount === 0) {
    throw notFound("Quiz not found");
  }
  const quiz = quizResult.rows[0];

  const problemsSql = `
    SELECT
      qp.quiz_problem_id AS "quizProblemId",
      qp.problem_id      AS "problemId",
      qp.points,
      qp.problem_order   AS "problemOrder",
      p.title            AS "problemTitle",
      p.description      AS "problemDescription"
    FROM quiz_problems qp
    JOIN problems p ON p.problem_id = qp.problem_id
    WHERE qp.quiz_id = $1
    ORDER BY qp.problem_order;
  `;
  const problemsResult = await pool.query(problemsSql, [quizId]);
  quiz.problems = problemsResult.rows;
  return quiz;
};

export const updateQuiz = async (
  quizId: number,
  data: QuizEdit
): Promise<void> => {
  await withTransaction(async (client) => {
    await client.query(
      `UPDATE quizzes SET
        title               = $1,
        description         = $2,
        time_limit_minutes  = $3,
        start_date          = $4,
        end_date            = $5,
        shuffle_problems    = $6
       WHERE quiz_id = $7`,
      [
        data.title,
        data.description,
        data.time_limit_minutes,
        data.startDate,
        data.endDate,
        data.shuffleProblems,
        quizId,
      ]
    );

    if (data.problems) {
      await client.query("DELETE FROM quiz_problems WHERE quiz_id = $1", [quizId]);
      const insertSql = `
        INSERT INTO quiz_problems (quiz_id, problem_id, points, problem_order)
        VALUES ($1, $2, $3, $4);
      `;
      for (const p of data.problems) {
        await client.query(insertSql, [quizId, p.problemId, p.points, p.problemOrder]);
      }
    }
  });
};

export const togglePublish = async (quizId: number): Promise<{ isPublished: boolean }> => {
  const { rows } = await pool.query(
    `UPDATE quizzes SET is_published = NOT is_published WHERE quiz_id = $1 RETURNING is_published AS "isPublished"`,
    [quizId]
  );
  if (!rows[0]) throw notFound("Quiz not found");
  return rows[0];
};

export const deleteQuiz = async (quizId: number): Promise<void> => {
  await pool.query("DELETE FROM quizzes WHERE quiz_id = $1", [quizId]);
};
