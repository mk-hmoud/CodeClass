import { describe, expect, it } from "vitest";
import { formatScore, scoreColor, summarize } from "./scores";
import { AssignmentProblem, ProblemProgress } from "@/types/Assignment";

const problems = [1, 2, 3].map((problemId) => ({ problem: { problemId }, points: 10 }) as AssignmentProblem);
const row = (problemId: number, more: Partial<ProblemProgress> = {}): ProblemProgress => ({
  problemId, submitted: true, passedTests: 2, totalTests: 2, gradingStatus: "graded", score: 10, gradesReleased: true, remainingAttempts: null, ...more,
});

describe("summarize", () => {
  it("goes on with the first problem that was not started, then with the first unsolved one", () => {
    const open = row(3, { submitted: false, score: null });
    expect(summarize(problems, [row(1, { passedTests: 1 }), row(2), open])).toMatchObject({ next: 2, submitted: 2, allSubmitted: false });
    expect(summarize(problems, [row(1), row(2, { passedTests: 1 }), row(3)])).toMatchObject({ next: 1, allSubmitted: true });
    expect(summarize(problems, [row(1), row(2), row(3)]).next).toBe(0);
    expect(summarize(problems, []).next).toBe(0);
  });

  it("adds up the grades, and says when some are missing", () => {
    expect(summarize(problems, [row(1), row(2, { score: 5 }), row(3, { score: null })])).toMatchObject({ score: 15, allGraded: false });
    expect(summarize(problems, [row(1, { score: null })])).toMatchObject({ score: null });
  });

  it("knows when no attempts are left", () => {
    expect(summarize(problems, [1, 2, 3].map((id) => row(id, { remainingAttempts: 0 }))).canRetry).toBe(false);
  });
});

it("shows scores without empty decimals and only full marks in green", () => {
  expect([formatScore("100.00"), formatScore(33.33), formatScore(null)]).toEqual(["100", "33.33", "—"]);
  expect([scoreColor(100, "100"), scoreColor(60, 100), scoreColor(33, 100)]).toEqual(["text-success", "text-warning", "text-destructive"]);
});
