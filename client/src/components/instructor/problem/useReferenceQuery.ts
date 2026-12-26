import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/apiError";
import { setupSqlOf, TestCaseRow } from "@/lib/testCaseRows";
import { isAborted, waitForVerdict } from "@/lib/waitForVerdict";
import { getRunStatus, runCode } from "@/services/JudgeService";
import { SchemaLibrary } from "@/types/SchemaLibrary";

/** Runs the reference query on the setup SQL and takes its result as the
 *  expected output. For the card, which stays while its fields are collapsed. */
export const useReferenceQuery = (
  row: TestCaseRow,
  schemaLibraries: SchemaLibrary[],
  onChange: (next: Partial<TestCaseRow>) => void
) => {
  const [isRunning, setIsRunning] = useState(false);
  const leaving = useRef(new AbortController());
  useEffect(() => {
    const controller = (leaving.current = new AbortController());
    return () => controller.abort();
  }, []);

  const generate = async () => {
    if (!row.refQuery.trim()) {
      toast.error("Enter a reference query first");
      return;
    }

    setIsRunning(true);
    try {
      const { jobId } = await runCode(row.refQuery, "sql", [
        { testCaseId: 1, input: setupSqlOf(row, schemaLibraries), expectedOutput: "", isPublic: true },
      ]);
      const verdict = await waitForVerdict(getRunStatus, jobId, { signal: leaving.current.signal });

      if (verdict.status === "pending") {
        toast.error("The query is taking longer than usual. Please try again in a moment.");
      } else if (verdict.status === "completed") {
        const result = verdict.testResults?.[0];
        if (result && (result.status === "passed" || result.status === "failed")) {
          onChange({ expectedOutput: result.actual ?? "" });
          toast.success("Expected output generated from your reference query");
        } else {
          toast.error(result?.error || result?.errorMessage || "Reference query failed to run");
        }
      } else {
        toast.error(verdict.error?.errorMessage || "Reference query failed to run");
      }
    } catch (error) {
      if (isAborted(error)) return;
      toast.error(apiErrorMessage(error, "Failed to generate expected output"));
    } finally {
      setIsRunning(false);
    }
  };

  return { isRunning, generate };
};
