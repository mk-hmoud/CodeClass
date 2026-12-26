import { expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderPage } from "@/test/page";

const problem = (problemId: number, title: string) => ({ problemId, title, description: "", testCases: [], tags: "" });
const createAssignment = vi.hoisted(() => vi.fn());
vi.mock("@/services/AssignmentService", () => ({ createAssignment }));
vi.mock("@/services/ProblemService", () => ({ getProblems: async () => [problem(1, "Sum"), problem(2, "Max")] }));
vi.mock("@/services/GroupService", () => ({ getGroups: async () => [] }));
vi.mock("@/services/LibraryService", () => ({ getLibraries: async () => [] }));
vi.mock("@/services/CollectionService", () => ({ getCollections: async () => [] }));
vi.mock("@/services/LanguageService", () => ({ getLanguages: async () => [{ language_id: 1, name: "python" }] }));
vi.mock("@/components/editors/AssignmentCodeEditor", () => ({ default: () => null }));

import AssignmentCreation from "./AssignmentCreation";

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
  expect(createAssignment).not.toHaveBeenCalled();
});
