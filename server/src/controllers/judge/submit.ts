// Graded submissions and their verdicts.
import logger from '../../config/logger';
import redisClient from '../../config/redis';
import { parseId } from '../../middleware/OwnershipMiddleware';
import {
  canStudentAccessAssignment,
  getAssignmentRuntime,
  getSubmissionAttemptCount,
  isAssignmentArchived,
  resolveAssignmentProblemId,
} from '../../models/AssignmentModel';
import { getLibraryCodeForAssignment } from '../../models/LibraryModel';
import { getAssignmentTestCases, getProblemOutputTypeForAssignment } from '../../models/ProblemModel';
import { createSubmission, discardSubmission, getSubmissionOutcome, getSubmissionStudentId, NOT_GRADED_MESSAGE } from '../../models/SubmissionModel';
import { finalizeAssignmentSubmission, interpretSubmitVerdict, submitVerdictKey } from '../../services/grading/Finalizer';
import { assertJudgeReachable, enqueueJob } from '../../services/grading/queue';
import { areValidStudentFiles, assembleSystemsJob, RunnerFile } from '../../services/systems/runnerJob';
import { JudgeVerdict } from '../../types';
import { badRequest, forbidden, HttpError, notFound, orAnswer } from '../../utils/errors';
import { handler } from '../../utils/handler';

const GRADING_DOWN = 'Grading is unavailable right now. Please try again in a minute.';

interface SubmitRequest {
  assignmentId: number;
  /** Which problem in the assignment; the first one when left out. */
  problemId?: number;
  code?: string;
  language: string;
  /** Systems problems submit files. */
  files?: RunnerFile[] | null;
}

/** Everything the judge needs to grade a submission. */
const gradingJob = async (assignmentId: number, problemId: number, { code, language, files }: SubmitRequest): Promise<object> => {
  const testCases = await getAssignmentTestCases(assignmentId, problemId);
  if (testCases.length === 0) throw new Error('No test cases found for assignment');

  const rt = await getAssignmentRuntime(assignmentId, problemId);
  if (rt?.runtime === 'systems') {
    // The worker routes runtime==="systems" to judge-systems and forwards
    // runnerInput verbatim; testCases are carried inside runnerInput.
    const runnerInput = JSON.stringify(await assembleSystemsJob(rt.problemId, files ?? []));
    return { runtime: 'systems', runnerInput, language, mode: 'submit' };
  }
  // Judging without the library or with the wrong output type would mark
  // correct code as wrong, so a failure to load either stops the submit.
  const [libraryCode, outputType] = await Promise.all([
    getLibraryCodeForAssignment(assignmentId, language, problemId),
    getProblemOutputTypeForAssignment(assignmentId, problemId),
  ]);
  return { code, language, testCases, mode: 'submit', libraryCode, outputType };
};

export const submitHandler = handler('Could not save your submission. Please try again.', async (req, res) => {
  const fn = 'submit';
  const studentId = req.user!.role_id;
  const body = req.body as SubmitRequest;
  const { assignmentId, code, language } = body;
  const files = body.files ?? [];
  if (body.files && !areValidStudentFiles(body.files)) {
    throw badRequest('Invalid file name. Use plain names such as main.c or src/util.c.');
  }
  if ((!code && files.length === 0) || !language || !assignmentId) throw badRequest('Missing required parameters');

  if (!(await canStudentAccessAssignment(assignmentId, studentId))) throw notFound('Assignment not found');
  if (await isAssignmentArchived(assignmentId)) throw forbidden('This class is archived and no longer accepts submissions.');
  const problemId = await resolveAssignmentProblemId(assignmentId, body.problemId);

  // Everything the judge needs is gathered before the submission is recorded,
  // so nothing that can go wrong here uses an attempt or leaves a dead row.
  assertJudgeReachable(GRADING_DOWN);
  const job = await orAnswer(500, 'Could not prepare your submission for grading. Please try again.', () =>
    gradingJob(assignmentId, problemId, body)
  );

  const submissionId = await createSubmission({
    studentId,
    assignmentId,
    problemId,
    language,
    code: code || files.map((f) => `/* ===== ${f.path} ===== */\n${f.content}`).join('\n\n'),
    files,
  });

  try {
    await enqueueJob(submissionId, job);
  } catch (err) {
    await discardSubmission(submissionId).catch((e) =>
      logger.error({ fn, submissionId, err: e }, 'Could not discard the submission that was not queued')
    );
    throw new HttpError(503, GRADING_DOWN, err);
  }
  logger.info({ fn, submissionId }, `Enqueued job for submission ${submissionId}`);

  // The submission is in; not knowing the count must not make it look failed.
  const attemptCount = await getSubmissionAttemptCount(assignmentId, studentId, problemId).catch((err) => {
    logger.error({ fn, submissionId, err }, 'Could not count the attempts');
    return 0;
  });
  res.status(202).json({ submissionId, job_id: submissionId, attemptCount });
});

export const getSubmitStatusHandler = handler('Failed to fetch submit status', async (req, res) => {
  const submissionId = parseId(req.params.jobId, 'submission');
  assertJudgeReachable();

  // Only the student who made the submission may read its verdict.
  const user = req.user!;
  if (user.role !== 'student' || (await getSubmissionStudentId(submissionId)) !== user.role_id) throw notFound('Submission not found');

  const raw = await redisClient.get(submitVerdictKey(submissionId));
  let outcome = await getSubmissionOutcome(submissionId);

  // The background finalizer would get to it within seconds; doing it here
  // means the student watching gets their stored grade in this response.
  if (raw !== null && (outcome?.status === 'queued' || outcome?.status === 'running')) {
    await finalizeAssignmentSubmission(submissionId, raw);
    outcome = await getSubmissionOutcome(submissionId);
  }

  if (!outcome || outcome.status === 'queued' || outcome.status === 'running') {
    res.json({ status: 'pending' } satisfies JudgeVerdict);
    return;
  }
  if (raw !== null) {
    res.json(interpretSubmitVerdict(raw).verdict);
    return;
  }

  // Final, but the judge's full verdict has expired from Redis: answer from
  // what was stored.
  const message = outcome.errorMessage ?? NOT_GRADED_MESSAGE;
  const verdict: JudgeVerdict = outcome.status === 'completed'
    ? { status: 'completed', testResults: [], metrics: { passedTests: outcome.passedTests ?? 0, totalTests: outcome.totalTests ?? 0 } }
    : { status: outcome.errorKind ?? 'system_error', error: { errorType: 'NOT_GRADED', errorMessage: message, fullError: message } };
  res.json(verdict);
});
