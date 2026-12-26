import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { address, renderPage } from "@/test/page";

const server = vi.hoisted(() => ({ getAssignmentById: vi.fn(), getMyProgress: vi.fn(), getRemainingAttempts: vi.fn() }));
vi.mock("@/services/AssignmentService", () => server);

import StudentAssignment from "./StudentAssignment";

const problem = (problemId: number, points: number) => ({ points, position: problemId, problem: { problemId, title: `Task ${problemId}`, testCases: [] } });
const progress = (problemId: number, score: number | null, submitted = true) =>
  ({ problemId, submitted, passedTests: score ? 1 : 0, totalTests: 1, gradingStatus: "graded", score, gradesReleased: true, remainingAttempts: null });

const open = (problems: ReturnType<typeof problem>[], mine: ReturnType<typeof progress>[]) => {
  server.getAssignmentById.mockResolvedValue({
    assignment: { assignmentId: 7, title: "Week 4", description: "", points: 100, dueDate: new Date(Date.now() + 9e8).toISOString(), problem: problems[0].problem, problems },
    submissions: null,
  });
  server.getMyProgress.mockResolvedValue(mine);
  server.getRemainingAttempts.mockResolvedValue(null);
  renderPage(<StudentAssignment />, "/student/classrooms/4/assignments/7/view", "/student/classrooms/:classroomId/assignments/:assignmentId/view");
};

beforeEach(() => vi.clearAllMocks());

it("says that the work was submitted, with its grade", async () => {
  open([problem(1, 100)], [progress(1, 100)]);
  expect(await screen.findByRole("button", { name: "Open my solution" })).toBeInTheDocument();
  expect(screen.getByText("Submitted, 100/100")).toBeInTheDocument();
  expect(screen.queryByText(/still improve/)).toBeNull();
});

it("says that a low grade can still be improved", async () => {
  open([problem(1, 100)], [progress(1, 33)]);
  expect(await screen.findByText(/You can still improve this/)).toBeInTheDocument();
});

it("goes on with the first problem that is not submitted", async () => {
  open([problem(1, 50), problem(2, 50)], [progress(1, 50), progress(2, null, false)]);
  fireEvent.click(await screen.findByRole("button", { name: "Continue with problem 2" }));
  expect(address()).toBe("/student/classrooms/4/assignments/7/solve?problem=2");
});
