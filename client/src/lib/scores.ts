import { AssignmentProblem, ProblemProgress } from "@/types/Assignment";

type Score = number | string | null | undefined;

/** 100, not "100.00": the server sends some scores as text with two decimals. */
export const formatScore = (score: Score): string => (score == null || score === "" ? "—" : String(Number(score)));

/** The text colour that fits a score: only full marks are green. */
export const scoreColor = (score: Score, max: Score): string => {
  const part = Number(max) > 0 ? Number(score) / Number(max) : 1;
  return part >= 1 ? "text-success" : part >= 0.5 ? "text-warning" : "text-destructive";
};

/** Where the student is in an assignment, from their progress in each of its problems. */
export const summarize = (problems: AssignmentProblem[], progress: ProblemProgress[]) => {
  const byId = new Map(progress.map((p) => [p.problemId, p]));
  const rows = problems.map((ap) => byId.get(ap.problem.problemId));
  const submitted = rows.filter((p) => p?.submitted).length;
  const solved = (p?: ProblemProgress) => !!p?.totalTests && p.passedTests === p.totalTests;
  const notStarted = rows.findIndex((p) => !p?.submitted);
  const unsolved = notStarted >= 0 ? notStarted : rows.findIndex((p) => !solved(p));
  const graded = rows.filter((p) => p?.score != null);
  return {
    submitted,
    allSubmitted: problems.length > 0 && submitted === problems.length,
    /** The sum of the grades so far. null while there is none to show. */
    score: graded.length > 0 ? graded.reduce((sum, p) => sum + Number(p!.score), 0) : null,
    allGraded: graded.length === problems.length,
    /** The problem to go on with: the first not started, else the first not solved, else the first. */
    next: Math.max(unsolved, 0),
    canRetry: rows.some((p) => p?.remainingAttempts == null || p.remainingAttempts > 0),
  };
};
