import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { address, renderPage } from "@/test/page";

const server = vi.hoisted(() => ({ getAssignmentById: vi.fn(), releaseGrades: vi.fn(), deleteAssignment: vi.fn(), updateAssignment: vi.fn(), isLabLimitOn: vi.fn() }));
vi.mock("@/services/AssignmentService", () => server);
const student = vi.hoisted(() => (student_id: number, name: string) => ({ student_id, name, email: `2500${student_id}@x`, enrollment_date: "2026-01-01" }));
vi.mock("@/services/ClassroomService", () => ({ getClassroomById: async () => ({ students: [student(1, "Ada"), student(2, "Bo"), student(3, "Cy")] }) }));
vi.mock("@/services/GroupService", () => ({ getGroups: async () => [] }));
const updateManualGrade = vi.hoisted(() => vi.fn());
vi.mock("@/services/GradesService", () => ({ updateManualGrade }));

import InstructorAssignment from "./InstructorAssignment";

const submission = (submissionId: number, studentId: number, gradingStatus: string) => ({
  submissionId, studentId, gradingStatus, studentName: ["", "Ada", "Bo"][studentId], submittedAt: `2026-12-0${submissionId}T10:00:00Z`, code: `code ${submissionId}`,
  autoScore: 50, verdict: { status: "completed", testResults: [] },
});

const open = () =>
  renderPage(<InstructorAssignment />, "/instructor/classrooms/4/assignments/7/view", "/instructor/classrooms/:classroomId/assignments/:assignmentId/view");

beforeEach(async () => {
  localStorage.setItem("token", "signed-in"); // The question about unsaved work is only for them.
  vi.clearAllMocks();
  server.getAssignmentById.mockResolvedValue({
    assignment: { assignmentId: 7, classroomId: 4, description: "Old text", dueDate: "2027-01-05T10:00:00Z", title: "Week 4", points: 100, grading_method: "Hybrid", grade_release_mode: "manual" },
    submissions: [submission(1, 1, "graded"), submission(2, 1, "graded"), submission(3, 2, "system graded")],
  });
  server.releaseGrades.mockResolvedValue({});
  server.isLabLimitOn.mockResolvedValue(false);
  server.deleteAssignment.mockResolvedValue(undefined);
  open();
  await screen.findByRole("heading", { name: "Week 4" });
});

it("says who will see the grades before it releases them", async () => {
  fireEvent.click(screen.getByRole("button", { name: "Release grades" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("2 students will see their grades and feedback. 1 submission still waits for a grade");
  expect(server.releaseGrades).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Release grades" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(server.releaseGrades).toHaveBeenCalledWith(7);
});

it("deletes the assignment after asking, and goes back to the class", async () => {
  fireEvent.keyDown(screen.getByRole("button", { name: "More actions" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete assignment" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("Its 3 submissions and their grades are deleted too.");
  expect(server.deleteAssignment).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Delete assignment" }));
  await waitFor(() => expect(address()).toBe("/instructor/classrooms/4/view"));
  expect(server.deleteAssignment).toHaveBeenCalledWith(7);
});

it("changes the title, due date and attempts", async () => {
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Title"), { target: { value: "" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(await dialog.findByText("Enter a title")).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText("Title"), { target: { value: "Week 5" } });
  fireEvent.change(dialog.getByLabelText("Due"), { target: { value: "2027-02-01T12:30" } });
  fireEvent.change(dialog.getByLabelText("Attempts per problem"), { target: { value: "3" } });
  fireEvent.click(dialog.getByRole("switch", { name: "Labs only" }));
  expect(await dialog.findByText(/Not active yet/)).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(server.updateAssignment).toHaveBeenCalledWith(7, {
    title: "Week 5", description: "Old text", due_date: new Date("2027-02-01T12:30").toISOString(), max_submissions: 3, labs_only: true,
  });
});

it("offers no publish time once students can see it", async () => {
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  expect(within(await screen.findByRole("dialog")).queryByLabelText("Publish")).toBeNull();
});

it("changes the publish time until the assignment opens", async () => {
  cleanup();
  const { assignment } = await server.getAssignmentById();
  const due = "2099-01-05T10:00";
  server.getAssignmentById.mockResolvedValue({
    assignment: { ...assignment, publishDate: new Date("2099-01-02T08:00").toISOString(), dueDate: new Date(due).toISOString() }, submissions: [],
  });
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
  const dialog = within(await screen.findByRole("dialog"));
  const publish = dialog.getByLabelText("Publish");
  const save = () => fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(publish).toHaveValue("2099-01-02T08:00");
  fireEvent.change(publish, { target: { value: "2020-01-01T08:00" } });
  expect(dialog.getByText(/Students will see the assignment immediately/)).toBeInTheDocument();
  fireEvent.change(publish, { target: { value: "2099-01-06T08:00" } });
  save();
  expect(await dialog.findByText("The due date must be after the publish date")).toBeInTheDocument();
  expect(server.updateAssignment).not.toHaveBeenCalled();
  fireEvent.change(publish, { target: { value: "2099-01-03T09:00" } });
  save();
  await waitFor(() => expect(server.updateAssignment).toHaveBeenCalledTimes(1));
  expect(server.updateAssignment.mock.calls[0][1]).toMatchObject({
    publish_date: new Date("2099-01-03T09:00").toISOString(), due_date: new Date(due).toISOString(),
  });
});

describe("the submissions", () => {
  const rows = () => screen.getAllByRole("row").slice(1).map((row) => within(row).getByRole("link").textContent);
  beforeEach(async () => {
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Submissions" }), { button: 0 });
    await screen.findAllByText("25001");
  });

  it("can be searched by student number, sorted and filtered", () => {
    expect(address()).toContain("?tab=submissions");
    expect(rows()).toEqual(["Bo", "Ada", "Ada"]); // The latest first.
    fireEvent.click(screen.getByRole("button", { name: "Student" }));
    expect(rows()).toEqual(["Ada", "Ada", "Bo"]);
    fireEvent.change(screen.getByLabelText("Search by name or student number"), { target: { value: "25002" } });
    expect(rows()).toEqual(["Bo"]);
    fireEvent.change(screen.getByLabelText("Search by name or student number"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /^Not submitted/ }));
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Cy25003"]);
  });

  it("open at their own address, and ask before a typed grade is lost", async () => {
    fireEvent.click(screen.getByRole("link", { name: "Bo" }));
    expect(address()).toContain("submission=3");
    expect(await screen.findByText("code 3")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Feedback"), { target: { value: "Nice" } });
    fireEvent.click(screen.getByRole("button", { name: "Back to submissions" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Leave without saving?");
    fireEvent.click(screen.getByRole("button", { name: "Stay here" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    updateManualGrade.mockResolvedValue({ submissionId: 3, finalScore: 70, gradingStatus: "graded" });
    fireEvent.change(screen.getByLabelText(/score \(0–100\)/i), { target: { value: "90" } });
    fireEvent.click(screen.getByRole("button", { name: "Save grade" }));
    await waitFor(() => expect(address()).not.toContain("submission=3"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(screen.getAllByRole("row")[1]).getByText("70")).toBeInTheDocument();
  });
});
