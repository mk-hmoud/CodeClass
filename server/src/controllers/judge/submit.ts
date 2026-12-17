// Graded submissions and their verdicts.
import logger from '../../config/logger';

import { Request, Response } from 'express';

import redisClient from '../../config/redis';
import { JudgeVerdict, TestCase } from '../../types';
import { getAssignmentTestCases, getProblemOutputTypeForAssignment } from '../../models/ProblemModel';
import { getLibraryCodeForAssignment } from '../../models/LibraryModel';
import { createSubmission, AttemptLimitReachedError, storeSubmissionFiles, getSubmissionStudentId, getSubmissionOutcome } from '../../models/SubmissionModel';
import { assembleSystemsJob } from '../../services/systems/runnerJob';
import { systemEventEmitter } from '../../services/statistics/emitter';
import { SubmissionCreatedEvent } from '../../services/statistics/events';
import { canStudentAccessAssignment, getSubmissionAttemptCount, getAssignmentRuntime, resolveAssignmentProblemId } from '../../models/AssignmentModel';
import { finalizeAssignmentSubmission, interpretSubmitVerdict, submitVerdictKey } from '../../services/grading/Finalizer';

export const submitHandler = async (req: Request, res: Response): Promise<void> => {
  const functionName = "submit";
  const { assignmentId, problemId: bodyProblemId, code, language, files } = req.body as {
    assignmentId: number;
    problemId?: number;   // which problem in the assignment; defaults to primary
    code: string;
    language: string;
    files?: { path: string; content: string }[];  // systems problems submit files
  };

  if (!req.user) {
    logger.warn(
      { fn: functionName },
      'No user in request.'
    );
    
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  if (req.user?.role !== "student") {
    logger.warn(
      { fn: functionName, userId: req.user?.id, role: req.user?.role },
      `User ${req.user?.id} is not a student`
    );
    res.status(403).json({ success: false, message: 'Forbidden: Student role required' });
    return;
  }

  const studentId = req.user.role_id as number;

  logger.info(
    { fn: functionName, studentId, assignmentId },
    `Student ${studentId} submitting assignment ${assignmentId}`
  );
  

  const hasFiles = Array.isArray(files) && files.length > 0;
  if ((!code && !hasFiles) || !language || !assignmentId) {
    res.status(400).json({ error: "Missing required parameters" });
    return;
  }

  try {
    if (!(await canStudentAccessAssignment(assignmentId, studentId))) {
      logger.warn(
        { fn: functionName, studentId, assignmentId },
        `Student ${studentId} may not submit to assignment ${assignmentId}`
      );
      res.status(404).json({ success: false, message: 'Assignment not found' });
      return;
    }
  } catch (err) {
    logger.error({ fn: functionName, error: err }, `Error checking assignment access: ${err}`);
    res.status(500).json({ success: false, message: 'Failed to verify assignment access' });
    return;
  }

  // Resolve (and validate membership of) the problem being submitted. Throws
  // if a bogus problemId that is not in this assignment is supplied.
  let problemId: number;
  try {
    problemId = await resolveAssignmentProblemId(assignmentId, bodyProblemId);
  } catch (err) {
    logger.warn({ fn: functionName, assignmentId, bodyProblemId }, `Invalid problem for assignment: ${err}`);
    res.status(404).json({ success: false, message: 'Problem not found in assignment' });
    return;
  }

  let submissionId: number;
  try {
    // The attempt limit is enforced inside createSubmission, atomically with
    // recording the attempt, so concurrent submits cannot both get through.
    const effectiveCode = code
      ? code
      : (files as { path: string; content: string }[])
          .map((f) => `/* ===== ${f.path} ===== */\n${f.content}`)
          .join("\n\n");
    submissionId = await createSubmission({
      studentId,
      assignmentId,
      problemId,
      language,
      code: effectiveCode,
    });

    logger.info(
      { fn: functionName, submissionId, assignmentId, studentId },
      `Created submission ${submissionId}`
    );

    const createdEvent: SubmissionCreatedEvent = {
      type: 'SUBMISSION_CREATED',
      timestamp: new Date().toISOString(),
      payload: { submissionId, assignmentId, studentId }
    };
    systemEventEmitter.emit('SUBMISSION_CREATED', createdEvent.payload);

  } catch (err) {
    if (err instanceof AttemptLimitReachedError) {
      res.status(403).json({ success: false, message: err.message });
      return;
    }
    logger.error(
      { fn: functionName, error: err },
      `Error creating submission: ${err}`
    );
    res.status(400).json({ error: (err as Error).message });
    return;
  }

  if (!redisClient.isReady) {
    logger.error(
      { fn: functionName },
      'Redis not ready'
    );
    res
      .status(503)
      .json({ error: "Service temporarily unavailable" });
    return;
  }

  let testCases: TestCase[];
  try {
    testCases = await getAssignmentTestCases(assignmentId, problemId);
    if (testCases.length === 0) {
      throw new Error("No test cases found for assignment");
    }
  } catch (err) {
    logger.error(
      { fn: functionName, assignmentId, error: err },
      `Error fetching test cases: ${err}`
    );
    res.status(500).json({ error: "Failed to load test cases" });
    return;
  }

  let libraryCode: string | null = null;
  try {
    libraryCode = await getLibraryCodeForAssignment(assignmentId, language, problemId);
  } catch (err) {
    logger.error(
      { fn: functionName, assignmentId, language, error: err },
      `Error fetching library code, proceeding without it: ${err}`
    );
  }

  let outputType: 'text' | 'image' = 'text';
  try {
    outputType = await getProblemOutputTypeForAssignment(assignmentId, problemId);
  } catch (err) {
    logger.error(
      { fn: functionName, assignmentId, error: err },
      `Error fetching problem output type, defaulting to text: ${err}`
    );
  }

  let jobData: string;
  try {
    const rt = await getAssignmentRuntime(assignmentId, problemId);
    if (rt?.runtime === "systems") {
      if (hasFiles) await storeSubmissionFiles(submissionId, files!);
      const job = await assembleSystemsJob(rt.problemId, files ?? []);
      // The worker routes runtime==="systems" to judge-systems and forwards
      // runnerInput verbatim; testCases are carried inside runnerInput.
      jobData = JSON.stringify({ runtime: "systems", runnerInput: JSON.stringify(job), language, mode: "submit" });
    } else {
      jobData = JSON.stringify({ code, language, testCases, mode: "submit", libraryCode, outputType });
    }
  } catch (err) {
    logger.error({ fn: functionName, submissionId, error: err }, `Error assembling job: ${err}`);
    res.status(500).json({ error: "Failed to assemble grading job" });
    return;
  }

  try {
    await redisClient.hSet(`judge:${submissionId}`, {
      data: jobData,
      createdAt: Date.now().toString(),
    });
    await redisClient.lPush("judge:queue", submissionId.toString());
    logger.info(
      { fn: functionName, submissionId },
      `Enqueued job ${submissionId} for submission ${submissionId}`
    );
  } catch (err) {
    logger.error(
      { fn: functionName, submissionId, error: err },
      `Error enqueuing job: ${err}`
    );
    
    res.status(500).json({ error: "Failed to queue grading job" });
    return;
  }

  let attemptCount = 0;
  try {
    attemptCount = await getSubmissionAttemptCount(assignmentId, studentId, problemId);
  } catch (err) {
    logger.error(
      { fn: functionName, assignmentId, studentId, error: err },
      `Error getting attempt count: ${err}`
    );
  }

  res.status(202).json({
    submissionId,
    job_id: submissionId,
    status_url: `/api/judge/status/${submissionId}`,
    attemptCount,
    attemptHistory: `/api/submissions/attempts/${assignmentId}` // Endpoint to retrieve attempt history
  });
}

export const getSubmitStatusHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  const fn = 'getSubmitStatus'
  const submissionId = parseInt(req.params.jobId as string, 10);
  logger.debug({ fn, submissionId }, `Checking submit status for job ${submissionId}`);

  if (Number.isNaN(submissionId)) {
    res.status(400).json({ error: "Invalid submission id" });
    return;
  }

  if (!redisClient.isReady) {
    logger.error({ fn }, 'Redis client not ready');
    res.status(503).json({ error: "Service temporarily unavailable" });
    return;
  }

  try {
    // Only the student who made the submission may read its verdict.
    const ownerStudentId = await getSubmissionStudentId(submissionId);
    if (ownerStudentId === null || req.user?.role !== "student" || ownerStudentId !== req.user.role_id) {
      res.status(404).json({ error: "Submission not found" });
      return;
    }

    const raw = await redisClient.get(submitVerdictKey(submissionId));
    let outcome = await getSubmissionOutcome(submissionId);

    // The background finalizer would get to it within seconds; doing it here
    // means the student watching gets their stored grade in this response.
    if (raw !== null && (outcome?.status === "queued" || outcome?.status === "running")) {
      await finalizeAssignmentSubmission(submissionId, raw);
      outcome = await getSubmissionOutcome(submissionId);
    }

    if (!outcome || outcome.status === "queued" || outcome.status === "running") {
      res.status(200).json({ status: "pending" } as JudgeVerdict);
      return;
    }

    if (raw !== null) {
      res.status(200).json(interpretSubmitVerdict(raw).verdict);
      return;
    }

    // Final, but the judge's full verdict has expired from Redis: answer from
    // what was stored.
    const verdict: JudgeVerdict = outcome.status === "completed"
      ? { status: "completed", testResults: [], metrics: { passedTests: outcome.passedTests ?? 0, totalTests: outcome.totalTests ?? 0 } }
      : { status: "system_error", error: { errorType: "NOT_GRADED", errorMessage: "This submission could not be graded.", fullError: "This submission could not be graded." } };
    res.status(200).json(verdict);
  } catch (err) {
    logger.error({ fn, submissionId, error: err }, `Error fetching verdict: ${err}`);
    res.status(500).json({
      status: "system_error",
      error: {
        errorType: "SYSTEM_ERROR",
        errorMessage: "Failed to fetch submit status",
        fullError: err instanceof Error ? err.message : "Unknown error",
      },
    });
  }
};
