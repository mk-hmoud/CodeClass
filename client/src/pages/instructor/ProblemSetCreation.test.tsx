import { it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { address, choose, renderPage } from "@/test/page";

const createProblem = vi.hoisted(() => vi.fn());
const ai = vi.hoisted(() => ({ generateProblemSet: vi.fn(), generateProblemDraft: vi.fn() }));
vi.mock("@/services/ProblemService", () => ({ createProblem, ...ai, getAiStatus: async () => false }));
vi.mock("@/services/ClassroomService", () => ({ getClassrooms: async () => [{ id: 6, name: "Intro", status: "active" }, { id: 7, name: "Old", status: "archived" }] }));

import ProblemSetCreation from "./ProblemSetCreation";

const open = (query = "?mode=import") => renderPage(<ProblemSetCreation />, `/set${query}`, "/set");

const problems = ["One", "Two", "Three"].map((title) => ({
  title, description: "d", testCases: [{ input: "1", expectedOutput: "1", isPublic: true }],
}));

it("saves only the missing problems when saving is tried again", async () => {
  let id = 0;
  createProblem
    .mockImplementationOnce(async () => ({ problemId: ++id }))
    .mockRejectedValueOnce(new Error("Network Error"))
    .mockImplementation(async () => ({ problemId: ++id }));
  open();
  fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: JSON.stringify({ problems }) } });
  fireEvent.click(screen.getByRole("button", { name: /load problems/i }));
  fireEvent.click(await screen.findByRole("button", { name: /save all 3/i }));
  fireEvent.click(await screen.findByRole("button", { name: /save all 2/i }));
  await waitFor(() => expect(createProblem).toHaveBeenCalledTimes(4));
  expect(createProblem.mock.calls.map(([p]) => p.title)).toEqual(["One", "Two", "Two", "Three"]);
  expect(await screen.findByText("One")).toBeInTheDocument();
});

it("stores a SQL set as text, the only kinds the server knows being text and image", async () => {
  createProblem.mockReset().mockResolvedValue({ problemId: 1 });
  open();
  const sql = problems.map((p) => ({ ...p, outputType: "sql" }));
  fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: JSON.stringify({ problems: sql }) } });
  fireEvent.click(screen.getByRole("button", { name: /load problems/i }));
  fireEvent.click(await screen.findByRole("button", { name: /save all 3/i }));
  await waitFor(() => expect(createProblem).toHaveBeenCalledTimes(3));
  expect(createProblem.mock.calls[0][0].outputType).toBe("text");
});

it("drafts a set, changes it, and goes on to an assignment with it", async () => {
  let id = 0;
  createProblem.mockReset().mockImplementation(async () => ({ problemId: ++id }));
  ai.generateProblemSet.mockResolvedValue(problems);
  ai.generateProblemDraft.mockResolvedValue({ ...problems[1], title: "Two again" });
  open("");
  fireEvent.change(screen.getByLabelText(/what should the set be about/i), { target: { value: "loops" } });
  fireEvent.click(screen.getByRole("button", { name: "Generate set" }));

  // Going back keeps the brief.
  fireEvent.click(await screen.findByRole("button", { name: "Back" }));
  expect(screen.getByLabelText(/what should the set be about/i)).toHaveValue("loops");
  fireEvent.click(screen.getByRole("button", { name: "Generate set" }));
  expect(ai.generateProblemSet).toHaveBeenLastCalledWith({ brief: "loops", count: 5, kind: "standard", outputType: "text" });

  fireEvent.click(await screen.findByRole("button", { name: /^1\. ?One/ }));
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  expect(screen.getByDisplayValue("Two")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
  expect(await screen.findByDisplayValue("Two again")).toBeInTheDocument();
  expect(ai.generateProblemDraft.mock.calls[0][0].brief).toContain('loops\n\nThis specific exercise — "Two": d');
  fireEvent.click(screen.getByRole("button", { name: "Add test" }));
  fireEvent.change(screen.getAllByRole("textbox").at(-1)!, { target: { value: "new" } });
  fireEvent.click(screen.getByRole("button", { name: "Save all 2" }));

  await screen.findByText("2 problems saved to your library.");
  expect(createProblem.mock.calls.map(([p]) => [p.title, p.testCases.length])).toEqual([["Two again", 2], ["Three", 1]]);
  expect(createProblem.mock.calls[0][0].testCases[1]).toEqual({ input: "", expectedOutput: "new", isPublic: false });
  await choose(screen.getByRole("combobox"), "Intro");
  fireEvent.click(screen.getByRole("button", { name: /continue/i }));
  expect(address()).toBe("/instructor/classrooms/6/assignments/create");
});

it("saves the edits made to each systems problem, also to those not on screen", async () => {
  createProblem.mockReset().mockResolvedValue({ problemId: 1 });
  open();
  const systems = ["A", "B"].map((title) => ({
    title, description: "d",
    systems: { buildCommand: `make ${title}`, entrypoint: "./app", files: [{ path: "m.c", content: "x", role: "template" }], testCases: [{ stdin: "", env: "", expectedOutput: "o", isPublic: true, compare: "exact" }] },
  }));
  fireEvent.change(screen.getAllByRole("textbox")[0], { target: { value: JSON.stringify({ problems: systems }) } });
  fireEvent.click(screen.getByRole("button", { name: /load problems/i }));
  fireEvent.change(await screen.findByDisplayValue("make A"), { target: { value: "make all" } });
  fireEvent.click(screen.getByRole("button", { name: /^2\. ?B/ }));
  expect(screen.queryByRole("button", { name: "Regenerate" })).toBeNull(); // Not from the AI.
  fireEvent.click(screen.getByRole("button", { name: "Save all 2" }));
  await waitFor(() => expect(createProblem).toHaveBeenCalledTimes(2));
  expect(createProblem.mock.calls.map(([p]) => p.buildCommand)).toEqual(["make all", "make B"]);
});
