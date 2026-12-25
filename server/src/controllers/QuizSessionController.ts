import pool from '../config/db';
import redisClient from '../config/redis';
import { parseId } from '../middleware/OwnershipMiddleware';
import {
  checkQuizProblemSubmittable,
  getMySession,
  getQuizSubmissionStudentId,
  getSession,
  getSessionOwners,
  startSession,
  submitSession,
} from '../models/QuizSessionModel';
import {
  createQuizSubmission,
  getQuizProblemTestCases,
  getQuizResults,
  getQuizSubmission,
  getSessionResults,
} from '../models/QuizSubmissionModel';
import { finalizeQuizSubmission, interpretSubmitVerdict, quizJobId, submitVerdictKey } from '../services/grading/Finalizer';
import { assertJudgeReachable, enqueueJob } from '../services/grading/queue';
import { JudgeVerdict } from '../types';
import { badRequest, HttpError, notFound } from '../utils/errors';
import { handler } from '../utils/handler';

// ── Session management ────────────────────────────────────────────────────────

export const getMySessionController = handler('Failed to fetch session.', async (req, res) => {
  res.json({ success: true, data: await getMySession(parseId(req.params.quizId, 'quiz'), req.user!.role_id) });
});

export const startSessionController = handler('Failed to start session.', async (req, res) => {
  res.json({ success: true, data: await startSession(parseId(req.params.quizId, 'quiz'), req.user!.role_id) });
});

export const getSessionController = handler('Failed to fetch session.', async (req, res) => {
  res.json({ success: true, data: await getSession(parseId(req.params.sessionId, 'session'), req.user!.role_id) });
});

export const submitSessionController = handler('Failed to submit session.', async (req, res) => {
  await submitSession(parseId(req.params.sessionId, 'session'), req.user!.role_id);
  res.json({ success: true, message: 'Quiz submitted.' });
});

// ── Per-problem code submission ───────────────────────────────────────────────

export const submitProblemController = handler('Failed to submit problem.', async (req, res) => {
  const sessionId = parseId(req.params.sessionId, 'session');
  const quizProblemId = parseId(req.params.quizProblemId, 'problem');
  const { code, languageId } = req.body as { code?: string; languageId?: number };
  if (!code || !languageId) throw badRequest('code and languageId are required.');
  if (code.length > 10000) throw badRequest('Code too long.');

  const check = await checkQuizProblemSubmittable(sessionId, req.user!.role_id, quizProblemId);
  if (!check.ok) throw new HttpError(check.status, check.message);
  assertJudgeReachable('Judge service temporarily unavailable.');

  const testCases = await getQuizProblemTestCases(quizProblemId);
  if (testCases.length === 0) throw new HttpError(500, 'No test cases found for this problem.');
  const { rows } = await pool.query('SELECT name FROM languages WHERE language_id = $1', [languageId]);
  if (rows.length === 0) throw badRequest('Invalid language ID.');

  const submissionId = await createQuizSubmission(sessionId, quizProblemId, languageId, code);
  await enqueueJob(quizJobId(submissionId), { code, language: rows[0].name, testCases, mode: 'submit' });
  res.status(202).json({
    success: true,
    data: { submissionId, jobId: submissionId, statusUrl: `/api/quizzes/submissions/${submissionId}/status` },
  });
});

export const getQuizSubmitStatusController = handler('Failed to fetch submit status.', async (req, res) => {
  const submissionId = parseId(req.params.submissionId, 'submission');
  // Only the student who made the submission may read its verdict.
  const user = req.user!;
  if (user.role !== 'student' || (await getQuizSubmissionStudentId(submissionId)) !== user.role_id) throw notFound('Submission not found');
  assertJudgeReachable();

  const raw = await redisClient.get(submitVerdictKey(quizJobId(submissionId)));
  let submission = await getQuizSubmission(submissionId);
  if (raw !== null && (submission.status === 'queued' || submission.status === 'running')) {
    await finalizeQuizSubmission(submissionId, raw);
    submission = await getQuizSubmission(submissionId);
  }

  if (submission.status === 'queued' || submission.status === 'running') {
    res.json({ status: 'pending' } satisfies JudgeVerdict);
    return;
  }

  if (raw !== null) {
    const { verdict } = interpretSubmitVerdict(raw);
    // Quizzes show plain pass counts, without the public/private split.
    if (verdict.status === 'completed' && verdict.metrics) {
      const { passedTests, totalTests, averageRuntime } = verdict.metrics;
      verdict.metrics = { passedTests, totalTests, averageRuntime };
    }
    res.json(verdict);
    return;
  }

  const message = 'This submission could not be graded.';
  const verdict: JudgeVerdict = submission.status === 'completed'
    ? { status: 'completed', testResults: [], metrics: { passedTests: submission.passed_tests ?? 0, totalTests: submission.total_tests ?? 0 } }
    : { status: 'system_error', error: { errorType: 'NOT_GRADED', errorMessage: message, fullError: message } };
  res.json(verdict);
});

// ── Results ───────────────────────────────────────────────────────────────────

export const getSessionResultsController = handler('Failed to fetch results.', async (req, res) => {
  const sessionId = parseId(req.params.sessionId, 'session');
  // The student who took the session, the instructor who owns the quiz, or an admin.
  const owners = await getSessionOwners(sessionId);
  const user = req.user!;
  const allowed =
    owners !== null &&
    (user.role === 'admin' ||
      (user.role === 'student' && owners.studentId === user.role_id) ||
      (user.role === 'instructor' && owners.instructorId === user.role_id));
  if (!allowed) throw notFound('Session not found');
  res.json({ success: true, data: await getSessionResults(sessionId) });
});

export const getQuizResultsController = handler('Failed to fetch quiz results.', async (req, res) => {
  res.json({ success: true, data: await getQuizResults(Number(req.params.quizId)) });
});
