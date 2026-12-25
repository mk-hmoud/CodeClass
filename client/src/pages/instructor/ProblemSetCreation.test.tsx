import { it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const createProblem = vi.hoisted(() => vi.fn());
vi.mock("@/services/ProblemService", () => ({ createProblem, generateProblemSet: vi.fn(), generateProblemDraft: vi.fn(), getAiStatus: async () => false }));
vi.mock("@/services/ClassroomService", () => ({ getClassrooms: async () => [] }));

import { QueryClientProvider } from "@tanstack/react-query";
import { makeQueryClient } from "@/lib/queryClient";
import ProblemSetCreation from "./ProblemSetCreation";

const open = () => render(
  <QueryClientProvider client={makeQueryClient()}>
    <MemoryRouter initialEntries={["/?mode=import"]}><ProblemSetCreation /></MemoryRouter>
  </QueryClientProvider>
);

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
