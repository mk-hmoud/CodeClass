import { describe, it, expect } from 'vitest';
import pool from '../../src/config/db';
import { checkQuizProblemSubmittable } from '../../src/models/QuizSessionModel';
import { createQuizSubmission } from '../../src/models/QuizSubmissionModel';
import { finalizeQuizSubmission } from '../../src/services/grading/Finalizer';
import { createAssignment, createUser, one, verdictFor } from '../helpers/fixtures';

const createQuiz = async (opts: { timeLimit?: number | null; endDate?: string | null; startedMinutesAgo?: number } = {}) => {
  const fx = await createAssignment();
  const quiz = await one(
    `INSERT INTO quizzes (classroom_id, instructor_id, title, time_limit_minutes, end_date, is_published)
     VALUES ($1, $2, 'Q', $3, $4, true) RETURNING quiz_id`,
    [fx.classroomId, fx.instructor.roleId, opts.timeLimit === undefined ? 30 : opts.timeLimit, opts.endDate ?? null]
  );
  const qp = await one(
    `INSERT INTO quiz_problems (quiz_id, problem_id, points, problem_order) VALUES ($1, $2, 12, 1) RETURNING quiz_problem_id`,
    [quiz.quiz_id, fx.problemId]
  );
  const session = await one(
    `INSERT INTO quiz_sessions (quiz_id, student_id, start_time, status)
     VALUES ($1, $2, now() - make_interval(mins => $3), 'in_progress') RETURNING session_id`,
    [quiz.quiz_id, fx.student.roleId, opts.startedMinutesAgo ?? 0]
  );
  return { fx, quizId: quiz.quiz_id, quizProblemId: qp.quiz_problem_id, sessionId: session.session_id };
};

describe('checkQuizProblemSubmittable', () => {
  it('allows the owner to submit during the quiz', async () => {
    const q = await createQuiz();
    expect(await checkQuizProblemSubmittable(q.sessionId, q.fx.student.roleId, q.quizProblemId)).toEqual({ ok: true });
  });

  it("refuses another student's session", async () => {
    const q = await createQuiz();
    const other = await createUser('student');
    expect(await checkQuizProblemSubmittable(q.sessionId, other.roleId, q.quizProblemId)).toMatchObject({ ok: false, status: 404 });
  });

  it('refuses a problem from a different quiz', async () => {
    const q = await createQuiz();
    const elsewhere = await createQuiz();
    expect(await checkQuizProblemSubmittable(q.sessionId, q.fx.student.roleId, elsewhere.quizProblemId)).toMatchObject({ ok: false, status: 404 });
  });

  it('refuses once the session is submitted', async () => {
    const q = await createQuiz();
    await pool.query(`UPDATE quiz_sessions SET status = 'submitted' WHERE session_id = $1`, [q.sessionId]);
    expect(await checkQuizProblemSubmittable(q.sessionId, q.fx.student.roleId, q.quizProblemId)).toMatchObject({ ok: false, status: 409 });
  });

  it('refuses after the time limit, allowing a short grace period', async () => {
    const late = await createQuiz({ timeLimit: 30, startedMinutesAgo: 31 });
    expect(await checkQuizProblemSubmittable(late.sessionId, late.fx.student.roleId, late.quizProblemId)).toMatchObject({ ok: false, status: 409 });
    const justIn = await createQuiz({ timeLimit: 30, startedMinutesAgo: 30 });
    expect(await checkQuizProblemSubmittable(justIn.sessionId, justIn.fx.student.roleId, justIn.quizProblemId)).toEqual({ ok: true });
  });

  it('refuses after the quiz end date', async () => {
    const q = await createQuiz({ timeLimit: null, endDate: new Date(Date.now() - 60_000).toISOString() });
    expect(await checkQuizProblemSubmittable(q.sessionId, q.fx.student.roleId, q.quizProblemId)).toMatchObject({ ok: false, status: 409 });
  });
});

describe('finalizeQuizSubmission', () => {
  it('saves results and the session score exactly once', async () => {
    const q = await createQuiz();
    const languageId = (await one(`SELECT language_id FROM languages WHERE name = 'python'`)).language_id;
    const id = await createQuizSubmission(q.sessionId, q.quizProblemId, languageId, 'x');
    const raw = verdictFor(q.fx.testCaseIds, [true, true, false], [true, true, false]);
    await Promise.all(Array.from({ length: 4 }, () => finalizeQuizSubmission(id, raw)));

    const sub = await one(`SELECT status, passed_tests, total_tests, auto_score FROM quiz_submissions WHERE submission_id = $1`, [id]);
    expect(sub).toMatchObject({ status: 'completed', passed_tests: 2, total_tests: 3 });
    expect(Number(sub.auto_score)).toBe(8); // 2/3 of 12 points
    expect(Number((await one(`SELECT count(*) FROM quiz_submission_results WHERE submission_id = $1`, [id])).count)).toBe(3);
    expect(Number((await one(`SELECT final_score FROM quiz_sessions WHERE session_id = $1`, [q.sessionId])).final_score)).toBe(8);
  });

  it('marks a compile error as error', async () => {
    const q = await createQuiz();
    const languageId = (await one(`SELECT language_id FROM languages WHERE name = 'python'`)).language_id;
    const id = await createQuizSubmission(q.sessionId, q.quizProblemId, languageId, 'x');
    await finalizeQuizSubmission(id, JSON.stringify({ status: 'compile_error', error: { errorMessage: 'bad' } }));
    expect((await one(`SELECT status FROM quiz_submissions WHERE submission_id = $1`, [id])).status).toBe('error');
  });
});
