import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { address, renderPage } from "@/test/page";

const server = vi.hoisted(() => ({ getAssignmentById: vi.fn(), releaseGrades: vi.fn(), deleteAssignment: vi.fn() }));
vi.mock("@/services/AssignmentService", () => server);

import InstructorAssignment from "./InstructorAssignment";

const submission = (submissionId: number, studentId: number, gradingStatus: string) => ({ submissionId, studentId, gradingStatus });

beforeEach(async () => {
  vi.clearAllMocks();
  server.getAssignmentById.mockResolvedValue({
    assignment: { assignmentId: 7, title: "Week 4", points: 100, grading_method: "Hybrid", grade_release_mode: "manual" },
    submissions: [submission(1, 1, "graded"), submission(2, 1, "graded"), submission(3, 2, "system graded")],
  });
  server.releaseGrades.mockResolvedValue({});
  server.deleteAssignment.mockResolvedValue(undefined);
  renderPage(<InstructorAssignment />, "/instructor/classrooms/4/assignments/7/view", "/instructor/classrooms/:classroomId/assignments/:assignmentId/view");
  await screen.findByRole("heading", { name: "Week 4" });
});

it("says who will see the grades before it releases them", async () => {
  fireEvent.click(screen.getByRole("button", { name: "Release Grades" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("2 students will see their grades and feedback. 1 submission still waits for a grade");
  expect(server.releaseGrades).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Release grades" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(server.releaseGrades).toHaveBeenCalledWith(7);
});

it("deletes the assignment after asking, and goes back to the class", async () => {
  fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete Assignment" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("Its 3 submissions and their grades are deleted too.");
  expect(server.deleteAssignment).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Delete assignment" }));
  await waitFor(() => expect(address()).toBe("/instructor/classrooms/4/view"));
  expect(server.deleteAssignment).toHaveBeenCalledWith(7);
});
