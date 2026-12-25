// Run (public tests, nothing recorded) and instructor preview grading; their verdicts.
import { Request, Response } from 'express';
import { nanoid } from 'nanoid';
import logger from '../../config/logger';
import redisClient from '../../config/redis';
import { assertOwner } from '../../middleware/OwnershipMiddleware';
import { claimRunSlot, TOO_MANY_RUNS } from '../../middleware/RateLimit';
import { canStudentAccessAssignment, getAssignmentRuntime, resolveAssignmentProblemId } from '../../models/AssignmentModel';
import { getLibraryCodeForAssignment } from '../../models/LibraryModel';
import { getAssignmentTestCases, getProblemOutputTypeForAssignment } from '../../models/ProblemModel';
import { assertJudgeReachable, enqueueJob } from '../../services/grading/queue';
import { areValidStudentFiles, assembleSystemsJob, RunnerFile } from '../../services/systems/runnerJob';
import { JudgeVerdict, TestCase, TestResult } from '../../types';
import { badRequest, HttpError, notFound } from '../../utils/errors';
import { handler } from '../../utils/handler';

interface RunRequest {
  code?: string;
  language?: string;
  testCases?: TestCase[];
  outputType?: 'text' | 'image';
  assignmentId?: number;
  problemId?: number;
  runtime?: string;
  files?: RunnerFile[] | null;
}

/** Run jobs carry the id of the user who queued them, so only that user can
 *  read the verdict back (job ids are random, but they also travel in URLs). */
const RUN_OWNER_FIELD = 'ownerUserId';

/** Each test case may take seconds, and Run takes them from the request. */
const MAX_RUN_TEST_CASES = 50;
const MAX_CODE_LENGTH = 10000;

/**
 * Refuses unless the signed-in user may run code against this assignment's
 * problem (which pulls its library code and, for systems problems, its hidden
 * files into the job): an enrolled student who can see it, the instructor who
 * owns it, or an admin.
 */
const assertMayUse = async (req: Request, assignmentId: number): Promise<void> => {
  const user = req.user!;
  if (user.role !== 'student') await assertOwner(req, 'assignment', assignmentId);
  else if (!(await canStudentAccessAssignment(assignmentId, user.role_id))) throw notFound('Assignment not found');
};

const assertValidFiles = (files: unknown): void => {
  if (files !== undefined && files !== null && !areValidStudentFiles(files)) {
    throw badRequest('Invalid file name. Use plain names such as main.c or src/util.c.');
  }
};

/** Queues a job that records nothing, for the user to poll by its id. */
const queueRun = async (req: Request, res: Response, buildJob: () => Promise<object>): Promise<void> => {
  const userId = req.user!.id;
  const jobId = nanoid();
  if (!(await claimRunSlot(userId, jobId))) throw new HttpError(429, TOO_MANY_RUNS);
  await enqueueJob(jobId, { ...(await buildJob()), mode: 'run' }, { [RUN_OWNER_FIELD]: String(userId) });
  res.status(202).json({ job_id: jobId });
};

const systemsJob = (runnerInput: object) => ({ runtime: 'systems', runnerInput: JSON.stringify(runnerInput), language: 'c' });

export const runCodeHandler = handler('Failed to queue run', async (req, res) => {
  const { code, language, testCases, outputType, assignmentId, problemId, runtime, files } = req.body as RunRequest;
  assertValidFiles(files);
  if (assignmentId) await assertMayUse(req, assignmentId);

  // Systems Run: build + run against PUBLIC tests only, no attempt recorded.
  if (runtime === 'systems') {
    if (!assignmentId || !files) throw badRequest('Missing files or assignmentId');
    assertJudgeReachable();
    const rt = await getAssignmentRuntime(assignmentId, await resolveAssignmentProblemId(assignmentId, problemId));
    if (rt?.runtime !== 'systems') throw badRequest('Not a systems assignment');
    await queueRun(req, res, async () => {
      const job = await assembleSystemsJob(rt.problemId, files);
      return systemsJob({ ...job, testCases: job.testCases.filter((t) => t.isPublic) });
    });
    return;
  }

  if (!code || !language || !Array.isArray(testCases)) throw badRequest('Missing required parameters');
  if (testCases.length > MAX_RUN_TEST_CASES) throw badRequest(`Run accepts at most ${MAX_RUN_TEST_CASES} test cases`);
  if (code.length > MAX_CODE_LENGTH) throw badRequest('Code too long');
  assertJudgeReachable();
  await queueRun(req, res, async () => ({
    code,
    language,
    testCases,
    outputType: outputType || 'text',
    // A failure here stops the run: without the library the student would see
    // compile errors that are not theirs.
    libraryCode: assignmentId ? await getLibraryCodeForAssignment(assignmentId, language, problemId) : null,
  }));
});

/**
 * Instructor "preview as student" full grade. Builds the SAME grading job a
 * student submit would (all tests, resolved server-side), but enqueues it as a
 * RUN job so the verdict is read back via the run-status path WITHOUT recording
 * any submission or attempt. Only for the instructor who owns the assignment.
 */
export const previewGradeHandler = handler('Failed to queue preview grade', async (req, res) => {
  const { assignmentId, problemId: requestedProblemId, code, language, files } = req.body as RunRequest;
  assertValidFiles(files);
  if ((!code && !files?.length) || !language || !assignmentId) throw badRequest('Missing required parameters');
  await assertOwner(req, 'assignment', assignmentId);
  assertJudgeReachable();

  const problemId = await resolveAssignmentProblemId(assignmentId, requestedProblemId);
  await queueRun(req, res, async () => {
    const rt = await getAssignmentRuntime(assignmentId, problemId);
    // All tests (public + private) -- the instructor is allowed to see them.
    if (rt?.runtime === 'systems') return systemsJob(await assembleSystemsJob(rt.problemId, files ?? []));
    const testCases = await getAssignmentTestCases(assignmentId, problemId);
    if (testCases.length === 0) throw new HttpError(500, 'No test cases found for this problem');
    return {
      code,
      language,
      testCases,
      libraryCode: await getLibraryCodeForAssignment(assignmentId, language, problemId),
      outputType: await getProblemOutputTypeForAssignment(assignmentId, problemId),
    };
  });
});

/** The judge's stored answer to a run, in the form the client reads. */
const runVerdict = (jobId: string, raw: string): JudgeVerdict => {
  const data = JSON.parse(raw);
  if (data.status === 'compile_error') {
    const { errorType, errorMessage, fullError } = data.error;
    return { status: 'compile_error', error: { errorType, errorMessage, fullError } };
  }
  if (Array.isArray(data.testResults) && data.status && data.metrics) return data;

  const testResults: TestResult[] | undefined = Array.isArray(data) ? data : data.testResults;
  if (!Array.isArray(testResults)) {
    logger.warn({ fn: 'runVerdict', jobId, rawSnippet: raw.substring(0, 200) }, 'Verdict has no test results');
    return { status: 'completed', testResults: [], metrics: { passedTests: 0, totalTests: 0, averageRuntime: 0 } };
  }
  const times = testResults.map((t) => t.executionTime).filter((ms): ms is number => typeof ms === 'number');
  return {
    status: 'completed',
    testResults,
    metrics: {
      passedTests: testResults.filter((t) => t.status === 'passed').length,
      totalTests: testResults.length,
      averageRuntime: times.length > 0 ? Math.round(times.reduce((sum, ms) => sum + ms, 0) / times.length) : 0,
    },
  };
};

export const getRunStatusHandler = handler('Failed to fetch run status', async (req, res) => {
  const jobId = String(req.params.jobId);
  assertJudgeReachable();
  // Unknown job and someone else's job look the same: 404.
  if ((await redisClient.hGet(`judge:${jobId}`, RUN_OWNER_FIELD)) !== String(req.user!.id)) throw notFound('Job not found');
  const raw = await redisClient.get(`judge:run:verdict:${jobId}`);
  res.json(raw === null ? { status: 'pending' } : runVerdict(jobId, raw));
});
