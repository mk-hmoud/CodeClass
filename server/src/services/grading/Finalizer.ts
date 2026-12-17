import redisClient from "../../config/redis";
import logger from "../../config/logger";
import { JudgeVerdict, TestResult } from "../../types";
import {
  claimSubmissionForFinalize,
  getUnfinishedSubmissions,
  uncountAttemptForSubmission,
} from "../../models/SubmissionModel";
import {
  getUnfinishedQuizSubmissions,
  markQuizSubmissionError,
  saveQuizSubmissionResults,
} from "../../models/QuizSubmissionModel";
import { calculateGrade } from "./Grader";
import { systemEventEmitter } from "../statistics/emitter";

/**
 * Turns judge verdicts into stored results and grades.
 *
 * This used to happen inside the student's status poll, so a submission was
 * only ever graded if the browser kept polling until the verdict arrived: a
 * closed tab meant no results, no grade, and the verdict expiring from Redis an
 * hour later. Now a background sweep finalizes every submission whose verdict
 * is in, and status polls call the same code so the student who is watching
 * gets their grade without waiting for the next sweep. Finalizing is guarded
 * by a database claim, so whichever caller gets there first does the work and
 * the rest do nothing.
 */

/** Assignment submissions use their id as the judge job id (as they always
 *  have). Quiz submissions number from a separate sequence, so they carry a
 *  prefix: with bare ids, quiz submission 42 and assignment submission 42
 *  overwrote each other's job and verdict in Redis. */
export const quizJobId = (quizSubmissionId: number): string => `quiz-${quizSubmissionId}`;
export const submitVerdictKey = (jobId: string | number): string => `judge:submit:verdict:${jobId}`;

export interface InterpretedVerdict {
  kind: "completed" | "compile_error" | "system_error";
  verdict: JudgeVerdict;
  testResults: TestResult[];
  passedTests: number;
  totalTests: number;
}

const errorVerdict = (
  status: "compile_error" | "system_error",
  error: { errorType?: string; errorMessage?: string; fullError?: string } | undefined,
  fallbackType: string,
  fallbackMessage: string
): JudgeVerdict => ({
  status,
  error: {
    errorType: error?.errorType ?? fallbackType,
    errorMessage: error?.errorMessage ?? fallbackMessage,
    fullError: error?.fullError ?? error?.errorMessage ?? fallbackMessage,
  },
});

/** Reads the judge's raw submit verdict into the shape the editor expects. */
export const interpretSubmitVerdict = (raw: string): InterpretedVerdict => {
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = { status: "system_error", error: { errorType: "JUDGE_ERROR", errorMessage: "The judge returned an unreadable result." } };
  }

  if (parsed?.status === "compile_error" || parsed?.status === "system_error") {
    // Runners nest the details under `error`; older code read them from the
    // top level, which is why compile errors on Submit showed no compiler output.
    const details = parsed.error ?? parsed;
    const verdict =
      parsed.status === "compile_error"
        ? errorVerdict("compile_error", details, "COMPILATION_FAILED", "Compilation failed")
        : errorVerdict("system_error", details, "JUDGE_ERROR", "The judge could not grade this submission.");
    return { kind: parsed.status, verdict, testResults: [], passedTests: 0, totalTests: 0 };
  }

  const testResults: TestResult[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.testResults)
      ? parsed.testResults
      : [];
  if (testResults.length === 0) {
    logger.warn({ fn: "interpretSubmitVerdict", rawSnippet: raw.substring(0, 200) }, "Verdict has no test results");
  }

  const publicTests = testResults.filter((t) => t.isPublic);
  const privateTests = testResults.filter((t) => !t.isPublic);
  const passedPublic = publicTests.filter((t) => t.status === "passed").length;
  const passedPrivate = privateTests.filter((t) => t.status === "passed").length;
  const timed = testResults.filter((t) => typeof t.executionTime === "number");
  const averageRuntime = timed.length > 0
    ? Math.round(timed.reduce((sum, t) => sum + (t.executionTime || 0), 0) / timed.length)
    : 0;

  return {
    kind: "completed",
    testResults,
    passedTests: passedPublic + passedPrivate,
    totalTests: testResults.length,
    verdict: {
      status: "completed",
      testResults,
      metrics: {
        privatePassedTests: passedPrivate,
        privateTestsTotal: privateTests.length,
        passedTests: passedPublic + passedPrivate,
        totalTests: testResults.length,
        averageRuntime,
      },
    },
  };
};

/** Verdict recorded for a job the judge lost (see the sweep below). */
const LOST_JOB_VERDICT = JSON.stringify({
  status: "system_error",
  error: {
    errorType: "JUDGE_LOST",
    errorMessage: "This submission was never graded because the judge lost it. It did not use up an attempt; please submit again.",
  },
});

/**
 * Stores results, grades, and announces a judged assignment submission.
 * Safe to call any number of times, concurrently: only the first call for a
 * submission does anything.
 */
export const finalizeAssignmentSubmission = async (submissionId: number, raw: string): Promise<void> => {
  const fn = "finalizeAssignmentSubmission";
  const v = interpretSubmitVerdict(raw);
  const claimed = await claimSubmissionForFinalize(
    submissionId,
    v.kind === "completed" ? "completed" : "error",
    v.testResults,
    v.kind === "completed" ? { passedTests: v.passedTests, totalTests: v.totalTests } : { passedTests: null, totalTests: null }
  );
  if (!claimed) return;

  if (v.kind !== "completed") {
    // A compile error is a typo and a system error is the judge's fault:
    // neither should cost the student one of their limited attempts.
    await uncountAttemptForSubmission(submissionId);
    logger.info({ fn, submissionId, kind: v.kind }, `Submission ${submissionId} finalized as ${v.kind}`);
    return;
  }

  const metrics = v.verdict.metrics!;
  try {
    const grade = await calculateGrade(
      submissionId,
      v.testResults,
      {
        passedTests: v.passedTests,
        totalTests: v.totalTests,
        privatePassedTests: metrics.privatePassedTests ?? 0,
        privateTotalTests: metrics.privateTestsTotal ?? 0,
        averageRuntime: metrics.averageRuntime ?? 0,
      },
      claimed.assignmentId
    );
    logger.info({ fn, submissionId, autoScore: grade.autoScore }, `Submission ${submissionId} graded: ${grade.autoScore}`);
  } catch (err) {
    logger.error({ fn, submissionId, error: err }, `Error calculating grade: ${err}`);
  }

  const publicTotal = v.totalTests - (metrics.privateTestsTotal ?? 0);
  systemEventEmitter.emit("SUBMISSION_COMPLETED", {
    submissionId,
    assignmentId: claimed.assignmentId,
    studentId: claimed.studentId,
    score: v.totalTests > 0 ? (v.passedTests / v.totalTests) * 100 : 0,
    passedTests: v.passedTests,
    totalTests: v.totalTests,
    publicPassedTests: v.passedTests - (metrics.privatePassedTests ?? 0),
    publicTotalTests: publicTotal,
    privatePassedTests: metrics.privatePassedTests ?? 0,
    privateTotalTests: metrics.privateTestsTotal ?? 0,
    averageRuntime: metrics.averageRuntime ?? 0,
    status: "completed",
    testResults: v.testResults,
  });
};

/** Quiz counterpart of finalizeAssignmentSubmission; same guarantees. */
export const finalizeQuizSubmission = async (submissionId: number, raw: string): Promise<void> => {
  const v = interpretSubmitVerdict(raw);
  const done = v.kind === "completed"
    ? await saveQuizSubmissionResults(submissionId, v.testResults)
    : await markQuizSubmissionError(submissionId);
  if (done) {
    logger.info({ fn: "finalizeQuizSubmission", submissionId, kind: v.kind }, `Quiz submission ${submissionId} finalized as ${v.kind}`);
  }
};

// ── Background sweep ─────────────────────────────────────────────────────────

const SWEEP_INTERVAL_MS = 5000;
/** Only look this far back. Older unfinished rows predate this sweep and their
 *  verdicts are long gone; deciding what to do with them is a manual call. */
const SWEEP_WINDOW_HOURS = 24;
/** A job missing from both judge queues with no verdict for this long is lost
 *  (a judge crash before restart recovery existed, a Redis flush). */
const LOST_AFTER_SECONDS = 20 * 60;
const SWEEP_BATCH = 200;

/** Whether the judge still has this job waiting or in progress. */
const isJobInJudge = async (jobId: string): Promise<boolean> => {
  const [pending, processing] = await Promise.all([
    redisClient.sendCommand(["LPOS", "judge:queue", jobId]),
    redisClient.sendCommand(["LPOS", "judge:processing_queue", jobId]),
  ]);
  return pending !== null || processing !== null;
};

const sweepOne = async (
  jobId: string,
  ageSeconds: number,
  finalize: (raw: string) => Promise<void>
): Promise<void> => {
  const raw = await redisClient.get(submitVerdictKey(jobId));
  if (raw !== null) {
    await finalize(raw);
    return;
  }
  if (ageSeconds >= LOST_AFTER_SECONDS && !(await isJobInJudge(jobId))) {
    logger.warn({ fn: "finalizerSweep", jobId, ageSeconds }, `Job ${jobId} has no verdict and is not queued; marking it lost`);
    await finalize(LOST_JOB_VERDICT);
  }
};

let sweeping = false;

/** One pass of the background sweep; exported for tests. */
export const sweep = async (): Promise<void> => {
  if (sweeping || !redisClient.isReady) return;
  sweeping = true;
  try {
    for (const { submissionId, ageSeconds } of await getUnfinishedSubmissions(SWEEP_WINDOW_HOURS, SWEEP_BATCH)) {
      await sweepOne(String(submissionId), ageSeconds, (raw) => finalizeAssignmentSubmission(submissionId, raw)).catch((err) =>
        logger.error({ fn: "finalizerSweep", submissionId, error: err }, `Finalizing submission ${submissionId} failed: ${err}`)
      );
    }
    for (const { submissionId, ageSeconds } of await getUnfinishedQuizSubmissions(SWEEP_WINDOW_HOURS, SWEEP_BATCH)) {
      await sweepOne(quizJobId(submissionId), ageSeconds, (raw) => finalizeQuizSubmission(submissionId, raw)).catch((err) =>
        logger.error({ fn: "finalizerSweep", quizSubmissionId: submissionId, error: err }, `Finalizing quiz submission ${submissionId} failed: ${err}`)
      );
    }
  } catch (err) {
    logger.error({ fn: "finalizerSweep", error: err }, `Finalizer sweep failed: ${err}`);
  } finally {
    sweeping = false;
  }
};

export const startFinalizer = (): void => {
  setInterval(() => void sweep(), SWEEP_INTERVAL_MS).unref();
  logger.info({ fn: "startFinalizer" }, `Submission finalizer running every ${SWEEP_INTERVAL_MS / 1000}s`);
};
