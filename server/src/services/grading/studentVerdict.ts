import { JudgeVerdict } from "../../types";

/**
 * The verdict as a student may see it. Results of private tests are removed:
 * they carry the hidden input and expected output (also inside the error text),
 * and hiding them in the client left them readable in the response. The counts
 * in `metrics` still cover them. Anything not explicitly public is dropped.
 */
export const toStudentVerdict = (verdict: JudgeVerdict): JudgeVerdict => {
  if (!verdict.testResults) return verdict;

  const visible: JudgeVerdict = {
    ...verdict,
    testResults: verdict.testResults.filter((r) => r.isPublic === true),
  };

  // Verdicts rebuilt from the database take `error` from a test's own message,
  // which for a private test quotes its expected output.
  const fromPrivateTest = verdict.testResults.some(
    (r) => r.isPublic !== true && r.errorMessage !== undefined && r.errorMessage === verdict.error?.errorMessage
  );
  if (verdict.error && fromPrivateTest) {
    const message = "A private test failed.";
    visible.error = { errorType: verdict.error.errorType, errorMessage: message, fullError: message };
  }
  return visible;
};
