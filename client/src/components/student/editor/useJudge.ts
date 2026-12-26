import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/apiError";
import { isAborted, waitForVerdict } from "@/lib/waitForVerdict";
import { CodeFile, getRunStatus, getSubmitStatus, previewGrade, runCode, runSystems, submit as submitWork } from "@/services/JudgeService";
import { Assignment } from "@/types/Assignment";
import { JudgeVerdict } from "@/types/TestCase";

/** What the student has written. Systems problems have files and no `code`. */
export interface Work {
  code: string;
  language: string;
  files?: CodeFile[];
}

const NO_VERDICT: JudgeVerdict = {
  status: "pending",
  testResults: [],
  metrics: { passedTests: 0, totalTests: 0, averageRuntime: 0 },
};

/** Image problems are graded by hand, so an image counts once it was made. */
export const passedCount = (verdict: JudgeVerdict, isImage: boolean): number =>
  isImage
    ? (verdict.testResults ?? []).filter((r) => r.status === "produced").length
    : verdict.metrics?.passedTests ?? 0;

interface Options {
  assignment: Assignment;
  /** An instructor trying it: grades against all tests and records nothing. */
  preview: boolean;
  getWork: () => Work;
  /** The verdict on an earlier submission. */
  earlier?: JudgeVerdict;
  /** After a recorded submission got its result. */
  onGraded: (work: Work, verdict: JudgeVerdict) => void;
}

/** Runs and submits the work, one at a time, and tells the student how it went. */
export const useJudge = ({ assignment, preview, getWork, earlier, onGraded }: Options) => {
  const { assignmentId, problem } = assignment;
  const isImage = problem?.outputType === "image";
  const [isRunning, setIsRunning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [runVerdict, setRunVerdict] = useState(NO_VERDICT);
  const [submitVerdict, setSubmitVerdict] = useState(earlier ?? NO_VERDICT);

  // Stops waiting for a verdict when the student leaves or switches problem.
  const leaving = useRef(new AbortController());
  useEffect(() => {
    const controller = (leaving.current = new AbortController());
    return () => controller.abort();
  }, []);

  /** True once there is a result for the test cases. */
  const run = async (): Promise<boolean> => {
    setIsRunning(true);
    setRunVerdict(NO_VERDICT);
    try {
      const { code, language, files } = getWork();
      const { jobId } = files
        ? await runSystems(assignmentId, files, problem?.problemId)
        : await runCode(code, language, problem?.testCases ?? [], problem?.outputType, assignmentId, problem?.problemId);
      const verdict = await waitForVerdict(getRunStatus, jobId, { signal: leaving.current.signal, onUpdate: setRunVerdict });

      if (verdict.status === "pending") {
        toast.error("Still running. This is taking longer than usual; please try again in a moment.");
      } else if (verdict.status === "compile_error") {
        toast.error(`Compile error: ${verdict.error?.errorMessage}`);
      } else if (verdict.status === "system_error") {
        toast.error("System error — please try again");
      } else if (verdict.status === "completed" && verdict.metrics) {
        const { totalTests = 0 } = verdict.metrics;
        const passed = passedCount(verdict, isImage);
        const say = passed === totalTests ? toast.success : toast.warning;
        if (isImage) {
          const cases = `${totalTests} test case${totalTests === 1 ? "" : "s"}`;
          say(passed === totalTests ? `Image produced for all ${cases}` : `${passed}/${cases} produced an image`);
        } else {
          say(passed === totalTests ? `All ${totalTests} tests passed!` : `${passed}/${totalTests} tests passed`);
        }
        return true;
      }
    } catch (error) {
      if (!isAborted(error)) toast.error(apiErrorMessage(error, "Failed to run code"));
    } finally {
      setIsRunning(false);
    }
    return false;
  };

  const submit = async (): Promise<void> => {
    setIsSubmitting(true);
    setSubmitVerdict(NO_VERDICT);
    const work = getWork();
    let recorded = false;
    try {
      // A preview's verdict comes from the run status, as nothing was recorded.
      const { jobId } = await (preview ? previewGrade : submitWork)(
        assignmentId, work.code, work.language, work.files, problem?.problemId
      );
      recorded = !preview;
      // Bounded: the judge can die or the queue can stall, and an endless wait
      // would leave the student on a spinner forever.
      const verdict = await waitForVerdict(preview ? getRunStatus : getSubmitStatus, jobId, {
        signal: leaving.current.signal,
        onUpdate: setSubmitVerdict,
      });

      if (verdict.status === "pending") {
        toast.error("Still judging — this is taking longer than usual. Check back in a moment" +
          (preview ? "." : "; your submission was recorded."));
      } else if (verdict.status === "compile_error") {
        toast.error(`Compile error: ${verdict.error?.errorMessage}`);
      } else if (verdict.status === "system_error") {
        // The judge failed, not the student's code; the attempt is given back.
        toast.error(verdict.error?.errorMessage || "The judge could not grade this. Please try again.");
      } else if (verdict.status === "completed" && verdict.metrics) {
        const { passedTests = 0, totalTests = 0, privatePassedTests = 0, privateTestsTotal = 0 } = verdict.metrics;
        if (preview) {
          if (passedTests === totalTests) toast.success(`Preview: all ${totalTests} tests passed 🎉`);
          else toast.warning(`Preview: ${passedTests}/${totalTests} tests passed`);
          return;
        }
        if (isImage) {
          toast.success("Submitted — your instructor will review the output and grade manually.");
        } else if (passedTests === totalTests && privatePassedTests === privateTestsTotal) {
          toast.success("All tests passed! 🎉");
        } else {
          toast.warning(`${passedTests}/${totalTests} public, ${privatePassedTests}/${privateTestsTotal} private passed`);
        }
        onGraded(work, verdict);
      }
    } catch (error) {
      if (isAborted(error)) return;
      toast.error(recorded
        ? "Your submission was recorded, but its result could not be loaded. Reload the page to see it."
        : apiErrorMessage(error, "Failed to submit code"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return { isRunning, isSubmitting, isWorking: isRunning || isSubmitting, runVerdict, submitVerdict, run, submit };
};
