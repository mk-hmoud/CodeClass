// Run (public tests, nothing recorded) and instructor preview grading; their verdicts.
import logger from '../../config/logger';

import { Request, Response } from 'express';
import { nanoid } from 'nanoid';

import redisClient from '../../config/redis';
import { claimRunSlot, TOO_MANY_RUNS } from '../../middleware/RateLimit';
import { JudgeVerdict, TestCase, TestResult } from '../../types';
import { getAssignmentTestCases, getProblemOutputTypeForAssignment } from '../../models/ProblemModel';
import { getLibraryCodeForAssignment } from '../../models/LibraryModel';
import { areValidStudentFiles, assembleSystemsJob } from '../../services/systems/runnerJob';
import { canStudentAccessAssignment, getAssignmentRuntime, resolveAssignmentProblemId, getAssignmentOwnerInstructorId } from '../../models/AssignmentModel';
import { getInstructorByUserId } from '../../models/InstructorModel';

interface RunCodeRequest {
  code: string;
  language: string;
  testCases: TestCase[];
  outputType?: 'text' | 'image';
  assignmentId?: number;
}

/**
 * Whether the signed-in user may run code against this assignment's problem
 * (which pulls its library code and, for systems problems, its hidden files
 * into the job): an enrolled student who can see it, the instructor who owns
 * it, or an admin.
 */
const canUseAssignment = async (user: NonNullable<Request['user']>, assignmentId: number): Promise<boolean> => {
  if (user.role === 'admin') return true;
  if (user.role === 'student') return canStudentAccessAssignment(assignmentId, user.role_id);
  if (user.role === 'instructor') return (await getAssignmentOwnerInstructorId(assignmentId)) === user.role_id;
  return false;
};

/** Run jobs carry the id of the user who queued them, so only that user can
 *  read the verdict back (job ids are random, but they also travel in URLs). */
const RUN_OWNER_FIELD = 'ownerUserId';

/** Each test case may take seconds, and Run takes them from the request. */
const MAX_RUN_TEST_CASES = 50;

export const runCodeHandler = async (req: Request, res: Response): Promise<void> => {
  const startTime = Date.now();
  const { code, language, testCases, outputType, assignmentId } = req.body as RunCodeRequest;
  const runtime = (req.body as { runtime?: string }).runtime;
  const files = (req.body as { files?: { path: string; content: string }[] }).files;
  const bodyProblemId = (req.body as { problemId?: number }).problemId;
  const user = req.user!;

  if (files !== undefined && files !== null && !areValidStudentFiles(files)) {
    res.status(400).json({ error: "Invalid file name. Use plain names such as main.c or src/util.c." });
    return;
  }

  if (assignmentId) {
    try {
      if (!(await canUseAssignment(user, assignmentId))) {
        res.status(404).json({ error: "Assignment not found" });
        return;
      }
    } catch (err) {
      logger.error({ fn: "runCode", assignmentId, error: err }, `Error checking assignment access: ${err}`);
      res.status(500).json({ error: "Failed to verify assignment access" });
      return;
    }
  }

  // Systems Run: build + run against PUBLIC tests only, no attempt recorded.
  if (runtime === "systems") {
    if (!assignmentId || !Array.isArray(files)) {
      res.status(400).json({ error: "Missing files or assignmentId" });
      return;
    }
    if (!redisClient.isReady) {
      res.status(503).json({ error: "Service temporarily unavailable" });
      return;
    }
    try {
      const pid = await resolveAssignmentProblemId(assignmentId, bodyProblemId);
      const rt = await getAssignmentRuntime(assignmentId, pid);
      if (rt?.runtime !== "systems") {
        res.status(400).json({ error: "Not a systems assignment" });
        return;
      }
      const job = await assembleSystemsJob(rt.problemId, files);
      job.testCases = job.testCases.filter((t) => t.isPublic);
      const jobId = nanoid();
      if (!(await claimRunSlot(user.id, jobId))) {
        res.status(429).json(TOO_MANY_RUNS);
        return;
      }
      await redisClient.hSet(`judge:${jobId}`, {
        data: JSON.stringify({ runtime: "systems", runnerInput: JSON.stringify(job), language: "c", mode: "run" }),
        createdAt: Date.now().toString(),
        [RUN_OWNER_FIELD]: String(user.id),
      });
      await redisClient.lPush("judge:queue", jobId);
      res.status(202).json({ job_id: jobId, status_url: `/api/judge/status/${jobId}` });
    } catch (err) {
      logger.error({ fn: "runCode", error: err }, `Systems run failed: ${err}`);
      res.status(500).json({ error: "Failed to queue run" });
    }
    return;
  }

  logger.info(
    { fn: 'runCode', language, codeLen: code?.length, testCount: testCases?.length },
    `Submission received – lang=${language}, codeLen=${code?.length}, tests=${testCases?.length}`
  );

  if (!code || !language || !Array.isArray(testCases)) {
    logger.warn(
      { fn: 'runCode' },
      'Invalid request – missing parameters'
    );
    res.status(400).json({ error: 'Missing required parameters' });
    return;
  }

  if (testCases.length > MAX_RUN_TEST_CASES) {
    res.status(400).json({ error: `Run accepts at most ${MAX_RUN_TEST_CASES} test cases` });
    return;
  }

  if (code.length > 10000) {
    logger.warn(
      { fn: 'runCode', codeLen: code.length },
      `Payload too large – codeLen=${code.length}`
    );
    res
      .status(400)
      .json({ error: 'Code too long' });
    return;
  }

  if (!redisClient.isReady) {
    logger.error(
      { fn: 'runCode' },
      'Redis client not ready, rejecting request'
    );
    res.status(503).json({ error: 'Service temporarily unavailable' });
    return;
  }

  try {
    const jobId = nanoid();
    if (!(await claimRunSlot(user.id, jobId))) {
      res.status(429).json(TOO_MANY_RUNS);
      return;
    }
    logger.debug(
      { fn: 'runCode', jobId },
      `Enqueueing job ${jobId}`
    );

    let libraryCode: string | null = null;
    if (assignmentId) {
      try {
        libraryCode = await getLibraryCodeForAssignment(assignmentId, language, bodyProblemId);
      } catch (err) {
        logger.error(
          { fn: 'runCode', assignmentId, language, error: err },
          `Error fetching library code, proceeding without it: ${err}`
        );
      }
    }

    const mode = "run";
    await redisClient.hSet(`judge:${jobId}`, {
      data: JSON.stringify({ code, language, testCases, mode, outputType: outputType || 'text', libraryCode }),
      createdAt: Date.now().toString(),
      [RUN_OWNER_FIELD]: String(user.id),
    });

    await redisClient.lPush('judge:queue', jobId);

    const duration = Date.now() - startTime;
    logger.info(
      { fn: 'runCode', jobId, durationMs: duration },
      `Job ${jobId} enqueued in ${duration}ms`
    );

    res.status(202).json({
      job_id: jobId,
      status_url: `/api/judge/status/${jobId}`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    logger.error(
      { fn: 'runCode', error: msg },
      `Failed to enqueue job – ${msg}`
    );
    res.status(500).json({
      error: 'Failed to queue submission',
      details: process.env.NODE_ENV === 'development' ? msg : undefined,
    });
  }
};

/**
 * Instructor "preview as student" full grade. Builds the SAME grading job a
 * student submit would (all tests, resolved server-side), but enqueues it as a
 * RUN job so the verdict is read back via the run-status path WITHOUT recording
 * any submission or attempt. Requires the caller to own the assignment.
 */
export const previewGradeHandler = async (req: Request, res: Response): Promise<void> => {
  const fn = "previewGrade";
  const { assignmentId, problemId: bodyProblemId, code, language, files } = req.body as {
    assignmentId: number; problemId?: number; code?: string; language: string;
    files?: { path: string; content: string }[];
  };

  if (req.user?.role !== "instructor") {
    res.status(403).json({ error: "Instructor role required" });
    return;
  }
  const instructor = await getInstructorByUserId(req.user.id);
  if (!instructor) {
    res.status(401).json({ error: "Instructor not identified" });
    return;
  }

  if (files !== undefined && files !== null && !areValidStudentFiles(files)) {
    res.status(400).json({ error: "Invalid file name. Use plain names such as main.c or src/util.c." });
    return;
  }

  const hasFiles = Array.isArray(files) && files.length > 0;
  if ((!code && !hasFiles) || !language || !assignmentId) {
    res.status(400).json({ error: "Missing required parameters" });
    return;
  }

  const owner = await getAssignmentOwnerInstructorId(assignmentId);
  if (owner === null || owner !== instructor.instructor_id) {
    res.status(404).json({ error: "Assignment not found" });
    return;
  }
  if (!redisClient.isReady) {
    res.status(503).json({ error: "Service temporarily unavailable" });
    return;
  }

  let problemId: number;
  try {
    problemId = await resolveAssignmentProblemId(assignmentId, bodyProblemId);
  } catch {
    res.status(404).json({ error: "Problem not found in assignment" });
    return;
  }

  try {
    const jobId = nanoid();
    if (!(await claimRunSlot(req.user.id, jobId))) {
      res.status(429).json(TOO_MANY_RUNS);
      return;
    }
    const rt = await getAssignmentRuntime(assignmentId, problemId);
    let data: string;
    if (rt?.runtime === "systems") {
      // All tests (public + private) -- the instructor is allowed to see them.
      const job = await assembleSystemsJob(rt.problemId, files ?? []);
      data = JSON.stringify({ runtime: "systems", runnerInput: JSON.stringify(job), language: "c", mode: "run" });
    } else {
      const testCases = await getAssignmentTestCases(assignmentId, problemId);
      if (testCases.length === 0) {
        res.status(500).json({ error: "No test cases found for this problem" });
        return;
      }
      let libraryCode: string | null = null;
      try { libraryCode = await getLibraryCodeForAssignment(assignmentId, language, problemId); } catch { /* optional */ }
      let outputType: 'text' | 'image' = 'text';
      try { outputType = await getProblemOutputTypeForAssignment(assignmentId, problemId); } catch { /* default */ }
      data = JSON.stringify({ code, language, testCases, mode: "run", libraryCode, outputType });
    }
    await redisClient.hSet(`judge:${jobId}`, { data, createdAt: Date.now().toString(), [RUN_OWNER_FIELD]: String(req.user.id) });
    await redisClient.lPush("judge:queue", jobId);
    logger.info({ fn, assignmentId, problemId, jobId }, `Queued preview grade ${jobId}`);
    res.status(202).json({ job_id: jobId, status_url: `/api/judge/status/run/${jobId}` });
  } catch (err) {
    logger.error({ fn, assignmentId, error: err }, `Preview grade failed: ${err}`);
    res.status(500).json({ error: "Failed to queue preview grade" });
  }
};

export const getRunStatusHandler = async (req: Request, res: Response): Promise<void> => {
  const { jobId } = req.params;
  logger.info(
    { fn: 'getRunStatus', jobId },
    `Checking status for job ${jobId}`
  );

  if (!redisClient.isReady) {
    logger.error(
      { fn: 'getRunStatus' },
      'Redis client not ready'
    );
    
    res.status(503).json({ error: 'Service temporarily unavailable' });
    return;
  }

  try {
    // Unknown job and someone else's job look the same: 404.
    const owner = await redisClient.hGet(`judge:${jobId}`, RUN_OWNER_FIELD);
    if (owner === undefined || owner === null || owner !== String(req.user!.id)) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }

    const raw = await redisClient.get(`judge:run:verdict:${jobId}`);
    
    if (raw === null) {
      const verdict: JudgeVerdict = { status: 'pending' };
      res.status(200).json(verdict);
      return;
    }

    const parsedData = JSON.parse(raw);
    
    if (parsedData.status === 'compile_error') {
      logger.warn(
        { fn: 'getRunStatus', jobId, raw: JSON.stringify(parsedData) },
        `No valid test results found in data: ${JSON.stringify(parsedData)}`
      );
      const verdict: JudgeVerdict = {
        status: 'compile_error',
        error: {
          errorType: parsedData.error.errorType,
          errorMessage: parsedData.error.errorMessage,
          fullError: parsedData.error.fullError
        }
      };
      res.status(200).json(verdict);
      return;
    }
    
    let testResults: TestResult[];
    
    if (Array.isArray(parsedData)) {
      testResults = parsedData;
    } else if (parsedData.testResults && Array.isArray(parsedData.testResults)) {
      testResults = parsedData.testResults;
      
      if (parsedData.status && parsedData.metrics) {
        res.status(200).json(parsedData);
        return;
      }
    } else {
      testResults = [];
      logger.warn(
        { fn: 'getRunStatus', jobId, rawSnippet: JSON.stringify(parsedData).substring(0, 200) },
        `No valid test results found in data: ${JSON.stringify(parsedData).substring(0, 200)}`
      );
    }
        
    const passed = testResults.filter((t) => t.status === 'passed').length;
    const total = testResults.length;
    
    const testsWithTime = testResults.filter((t) => typeof t.executionTime === 'number');
    const avg = testsWithTime.length > 0 
      ? testsWithTime.reduce((sum, t) => sum + (t.executionTime || 0), 0) / testsWithTime.length
      : 0;
    
    const verdict: JudgeVerdict = {
      status: 'completed',
      testResults: testResults,
      metrics: { 
        passedTests: passed, 
        totalTests: total, 
        averageRuntime: Math.round(avg) 
      }
    };

    res.status(200).json(verdict);
  } catch (err) {
    logger.error(
      { fn: 'getRunStatus', jobId, error: err },
      `Error fetching verdict: ${err}`
    );
    res.status(500).json({ 
      status: 'system_error',
      error: {
        errorType: 'SYSTEM_ERROR',
        errorMessage: 'Failed to fetch run status',
        fullError: err instanceof Error ? err.message : 'Unknown error'
      }
    });
  }
};
