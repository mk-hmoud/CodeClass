// Graded submissions and their verdicts.
import logger from '../../config/logger';

import { Request, Response } from 'express';

import redisClient from '../../config/redis';
import { JudgeVerdict } from '../../types';
import { getAssignmentTestCases, getProblemOutputTypeForAssignment } from '../../models/ProblemModel';
import { getLibraryCodeForAssignment } from '../../models/LibraryModel';
import { createSubmission, discardSubmission, AttemptLimitReachedError, UnsupportedLanguageError, getSubmissionStudentId, getSubmissionOutcome, NOT_GRADED_MESSAGE } from '../../models/SubmissionModel';
import { areValidStudentFiles, assembleSystemsJob } from '../../services/systems/runnerJob';
import { canStudentAccessAssignment, isAssignmentArchived, getSubmissionAttemptCount, getAssignmentRuntime, resolveAssignmentProblemId } from '../../models/AssignmentModel';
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

  logger.debug(
    { fn: functionName, studentId, assignmentId },
    `Student ${studentId} submitting assignment ${assignmentId}`
  );
  

  if (files !== undefined && files !== null && !areValidStudentFiles(files)) {
    res.status(400).json({ error: "Invalid file name. Use plain names such as main.c or src/util.c." });
    return;
  }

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
    if (await isAssignmentArchived(assignmentId)) {
      res.status(403).json({ success: false, message: 'This class is archived and no longer accepts submissions.' });
      return;
    }
  } catch (err) {
    logger.error({ fn: functionName, err }, `Error checking assignment access: ${err}`);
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

  // Everything the judge needs is gathered before the submission is recorded,
  // so nothing that can go wrong here uses an attempt or leaves a dead row.
  if (!redisClient.isReady) {
    logger.error({ fn: functionName }, 'Redis not ready');
    res.status(503).json({ success: false, message: "Grading is unavailable right now. Please try again in a minute." });
    return;
  }

  let jobData: string;
  try {
    const testCases = await getAssignmentTestCases(assignmentId, problemId);
    if (testCases.length === 0) throw new Error("No test cases found for assignment");

    const rt = await getAssignmentRuntime(assignmentId, problemId);
    if (rt?.runtime === "systems") {
      const job = await assembleSystemsJob(rt.problemId, files ?? []);
      // The worker routes runtime==="systems" to judge-systems and forwards
      // runnerInput verbatim; testCases are carried inside runnerInput.
      jobData = JSON.stringify({ runtime: "systems", runnerInput: JSON.stringify(job), language, mode: "submit" });
    } else {
      // Judging without the library or with the wrong output type would mark
      // correct code as wrong, so a failure to load either stops the submit.
      const [libraryCode, outputType] = await Promise.all([
        getLibraryCodeForAssignment(assignmentId, language, problemId),
        getProblemOutputTypeForAssignment(assignmentId, problemId),
      ]);
      jobData = JSON.stringify({ code, language, testCases, mode: "submit", libraryCode, outputType });
    }
  } catch (err) {
    logger.error({ fn: functionName, assignmentId, problemId, err }, `Error preparing the grading job: ${err}`);
    res.status(500).json({ success: false, message: "Could not prepare your submission for grading. Please try again." });
    return;
  }

  let submissionId: number;
  try {
    // The attempt limit is enforced inside createSubmission, atomically with
    // recording the attempt, so concurrent submits cannot both get through.
    const effectiveCode = code
      ? code
      : files!.map((f) => `/* ===== ${f.path} ===== */\n${f.content}`).join("\n\n");
    submissionId = await createSubmission({
      studentId,
      assignmentId,
      problemId,
      language,
      code: effectiveCode,
      files: files ?? [],
    });
  } catch (err) {
    if (err instanceof AttemptLimitReachedError) {
      res.status(403).json({ success: false, message: err.message });
      return;
    }
    if (err instanceof UnsupportedLanguageError) {
      res.status(400).json({ success: false, message: err.message });
      return;
    }
    logger.error({ fn: functionName, err }, `Error creating submission: ${err}`);
    res.status(500).json({ success: false, message: "Could not save your submission. Please try again." });
    return;
  }

  try {
    await redisClient.hSet(`judge:${submissionId}`, {
      data: jobData,
      createdAt: Date.now().toString(),
    });
    await redisClient.lPush("judge:queue", submissionId.toString());
    logger.info({ fn: functionName, submissionId }, `Enqueued job for submission ${submissionId}`);
  } catch (err) {
    logger.error({ fn: functionName, submissionId, err }, `Error enqueuing job: ${err}`);
    await discardSubmission(submissionId).catch((e) =>
      logger.error({ fn: functionName, submissionId, err: e }, "Could not discard the submission that was not queued")
    );
    res.status(503).json({ success: false, message: "Grading is unavailable right now. Please try again in a minute." });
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
    attemptCount,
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
      : {
          status: outcome.errorKind ?? "system_error",
          error: {
            errorType: "NOT_GRADED",
            errorMessage: outcome.errorMessage ?? NOT_GRADED_MESSAGE,
            fullError: outcome.errorMessage ?? NOT_GRADED_MESSAGE,
          },
        };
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
