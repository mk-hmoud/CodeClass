import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderPage } from "@/test/page";

const problem = (problemId: number, title: string) => ({ problemId, title, description: "", testCases: [], tags: "" });
const createAssignment = vi.hoisted(() => vi.fn());
vi.mock("@/services/AssignmentService", () => ({ createAssignment, isLabLimitOn: async () => true }));
vi.mock("@/services/ProblemService", () => ({ getProblems: async () => [problem(1, "Sum"), problem(2, "Max")] }));
vi.mock("@/services/GroupService", () => ({ getGroups: async () => [] }));
vi.mock("@/services/LibraryService", () => ({ getLibraries: async () => [] }));
vi.mock("@/services/CollectionService", () => ({ getCollections: async () => [] }));
vi.mock("@/services/LanguageService", () => ({ getLanguages: async () => [{ language_id: 1, name: "python" }] }));
vi.mock("@/components/editors/AssignmentCodeEditor", () => ({ default: () => null }));

import AssignmentCreation from "./AssignmentCreation";

beforeEach(() => createAssignment.mockReset().mockResolvedValue({ assignmentId: 9 }));
afterEach(() => { vi.useRealTimers(); });

it("says what is missing next to each field", async () => {
  renderPage(<AssignmentCreation />, "/instructor/classrooms/4/assignments/create", "/instructor/classrooms/:classroomId/assignments/create");
  const create = () => fireEvent.click(screen.getByRole("button", { name: "Create assignment" }));
  expect(screen.queryByText("Add at least one problem.")).toBeNull();
  create();
  expect(await screen.findByText("Add at least one problem.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Add problems" }));
  for (const name of [/Sum/, /Max/]) fireEvent.click(await screen.findByRole("option", { name }));
  fireEvent.click(screen.getByRole("button", { name: /^Add 2/ }));
  fireEvent.change(screen.getByLabelText(/Due Time/), { target: { value: "23:59" } });
  create();
  expect(await screen.findByText("Give an assignment with several problems a title.")).toBeInTheDocument();
  expect(screen.queryByText("Add at least one problem.")).toBeNull();
  expect(screen.getAllByText(/Pick at least one language\./)).toHaveLength(2);
  expect(screen.getByText("Choose a publish date, or turn on Publish Immediately.")).toBeInTheDocument();
  expect(createAssignment).not.toHaveBeenCalled();
});

/** Sunday evening, with everything filled in but the publish date. */
const fillIn = async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 27, 21, 0) });
  renderPage(<AssignmentCreation />, "/instructor/classrooms/4/assignments/create", "/instructor/classrooms/:classroomId/assignments/create");
  fireEvent.click(screen.getByRole("button", { name: "Add problems" }));
  fireEvent.click(await screen.findByRole("option", { name: /Sum/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Add 1/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Settings of Sum" }));
  fireEvent.click(await screen.findByRole("button", { name: "Python" }));
};
const pickDay = async (day: string) => {
  fireEvent.click(screen.getByRole("button", { name: /Publish Date/ }));
  fireEvent.click(await screen.findByRole("gridcell", { name: day }));
};
const setTime = (value: string) => fireEvent.change(screen.getByLabelText(/Publish Time/), { target: { value } });
const create = () => fireEvent.click(screen.getByRole("button", { name: "Create assignment", hidden: true }));

it("starts without a publish date, and warns when the chosen time has passed", async () => {
  await fillIn();
  expect(screen.getByRole("button", { name: /Publish Date/ })).toHaveTextContent("Pick a date");
  await pickDay("27");
  setTime("08:00");
  create();
  const dialog = await screen.findByRole("dialog", { name: /Confirm/ });
  expect(within(dialog).getByRole("alert")).toHaveTextContent("Students will see this assignment immediately.");
  expect(createAssignment).not.toHaveBeenCalled();
});

it("opens at the chosen time, without a warning when that is still to come", async () => {
  await fillIn();
  await pickDay("28");
  const setDueTime = (value: string) => fireEvent.change(screen.getByLabelText(/Due Time/), { target: { value } });
  setTime("");
  setDueTime("");
  create();
  expect(await screen.findByText("Choose a publish time.")).toBeInTheDocument();
  expect(screen.getByText("Choose a due time.")).toBeInTheDocument();
  setTime("08:00");
  setDueTime("23:59");
  fireEvent.click(screen.getByRole("switch", { name: "Labs only" }));
  create();
  const dialog = await screen.findByRole("dialog", { name: /Confirm/ });
  expect(within(dialog).queryByRole("alert")).toBeNull();
  expect(dialog).toHaveTextContent("Labs only:Yes");
  fireEvent.click(within(dialog).getByRole("button", { name: /Confirm/ }));
  await waitFor(() => expect(createAssignment).toHaveBeenCalled());
  expect(createAssignment.mock.calls[0][0].publish_date).toEqual(new Date(2026, 11, 28, 8, 0));
  expect(createAssignment.mock.calls[0][0].labs_only).toBe(true);
});
