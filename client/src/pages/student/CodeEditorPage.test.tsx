import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { address, choose, renderPage } from "@/test/page";
import { makeToken } from "@/test/token";

// ── A stand-in for the text editor, which does not run in jsdom ──────────────
const fake = vi.hoisted(() => {
  type Model = { value: string; changed: (() => void)[] };
  const state = { open: null as Model | null, language: "", shortcuts: new Map<number, () => void>(), models: new Map<string, unknown>() };
  const makeModel = (value: string) => {
    const model = {
      value, changed: [] as (() => void)[],
      getValue: () => model.value,
      setValue: (v: string) => { model.value = v; model.changed.forEach((f) => f()); },
      onDidChangeContent: (f: () => void) => { model.changed.push(f); },
      getFullModelRange: () => ({}),
      pushEditOperations: (_: unknown, [edit]: { text: string }[]) => model.setValue(edit.text),
      dispose: () => {},
    };
    return model;
  };
  const monaco = {
    KeyMod: { CtrlCmd: 1000, Shift: 2000 },
    KeyCode: { Enter: 3 },
    Uri: { parse: (path: string) => path },
    editor: {
      getModel: () => null,
      createModel: (value: string) => makeModel(value),
      setTheme: () => {},
      setModelLanguage: (_: unknown, language: string) => { state.language = language; },
      create: (_: unknown, options: { value?: string; language?: string; model?: ReturnType<typeof makeModel> }) => {
        let model = options.model ?? makeModel(options.value ?? "");
        state.open = model;
        state.language = options.language ?? "";
        return {
          getValue: () => model.value,
          setValue: (v: string) => model.setValue(v),
          getModel: () => model,
          setModel: (m: typeof model) => { model = m; state.open = m; },
          updateOptions: () => {},
          onDidChangeModelContent: (f: () => void) => { model.changed.push(f); },
          addCommand: (keys: number, f: () => void) => { state.shortcuts.set(keys, f); },
          dispose: () => { state.open = null; },
        };
      },
    },
  };
  return { state, monaco };
});
vi.mock("@/lib/monaco", () => fake.monaco);

const server = vi.hoisted(() => ({
  getAssignmentById: vi.fn(), getAssignmentPreview: vi.fn(), getMyProgress: vi.fn(),
  getMySubmission: vi.fn(), getRemainingAttempts: vi.fn(),
  runCode: vi.fn(), runSystems: vi.fn(), submit: vi.fn(), previewGrade: vi.fn(), getRunStatus: vi.fn(), getSubmitStatus: vi.fn(),
}));
vi.mock("@/services/AssignmentService", () => server);
vi.mock("@/services/JudgeService", () => server);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/waitForVerdict", async (original) => {
  const real = await original<typeof import("@/lib/waitForVerdict")>();
  return {
    ...real,
    waitForVerdict: ((getStatus, jobId, options) =>
      real.waitForVerdict(getStatus, jobId, { ...options, intervalMs: 1 })) as typeof real.waitForVerdict,
  };
});

import CodeEditorPage from "./CodeEditorPage";
import { SESSION_ENDING_EVENT } from "@/services/APIclient";
import { getCodeDraft, saveCodeDraft } from "@/utils/CodeDraftManager";

// ── What the server has ──────────────────────────────────────────────────────
const languages = [
  { language: { language_id: 1, name: "python" }, initial_code: "# python start" },
  { language: { language_id: 2, name: "javascript" }, initial_code: "// js start" },
];
const problem = (problemId: number, title: string, more = {}) => ({
  problemId, title, description: `About ${title}`, outputType: "text",
  testCases: [
    { testCaseId: 11, input: "1 2", expectedOutput: "3", isPublic: true },
    { testCaseId: 12, input: "5 5", expectedOutput: "10", isPublic: true },
  ],
  ...more,
});
const assignmentWith = (...problems: ReturnType<typeof problem>[]) => ({
  assignmentId: 7, classroomId: 4, title: "Homework", description: "", grading_method: "Automatic", points: 100,
  problem: problems[0], languages,
  problems: problems.map((p, position) => ({ problem: p, points: 10 + position, position, languages })),
});
const one = assignmentWith(problem(21, "Adding"));
const two = assignmentWith(problem(21, "Adding"), problem(22, "Halving"));
const systems = assignmentWith(problem(31, "Pipes", {
  runtime: "systems",
  files: [
    { path: "main.c", content: "int main;", role: "template" },
    { path: "lib.h", content: "#pragma once", role: "readonly" },
  ],
}));

const result = (testCaseId: number, status: string, actual: string) =>
  ({ testCaseId, status, actual, isPublic: true, executionTime: 5, input: [] });
const verdict = (passed: number, privatePassed = 3) => ({
  status: "completed",
  testResults: [result(11, "passed", "3"), result(12, passed === 2 ? "passed" : "failed", passed === 2 ? "10" : "55")],
  metrics: { passedTests: passed, totalTests: 2, averageRuntime: 5, privatePassedTests: privatePassed, privateTestsTotal: 3 },
});
const compileError = { status: "compile_error", error: { errorType: "x", errorMessage: "line 1: oops", fullError: "line 1: oops" } };
const earlier = {
  submissionId: 5, studentId: 1, studentName: "Ada", assignmentId: 7, languageId: 2, code: "submitted()",
  submittedAt: "2026-12-20T10:00:00Z", passedTests: 1, totalTests: 2, gradingStatus: "graded",
  finalScore: 6, autoScore: 5, gradesReleased: true, feedback: "Nice try", verdict: verdict(1, 2),
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  localStorage.setItem("token", makeToken({ id: 1, role: "student", first_name: "Ada", last_name: "L", email: "42@x" }));
  fake.state.open = null;
  server.getAssignmentById.mockResolvedValue({ assignment: one, submissions: null });
  server.getMyProgress.mockResolvedValue([]);
  server.getMySubmission.mockResolvedValue(null);
  server.getRemainingAttempts.mockResolvedValue(null);
  for (const f of [server.runCode, server.runSystems, server.submit, server.previewGrade]) f.mockResolvedValue({ jobId: "j" });
  server.getRunStatus.mockResolvedValue(verdict(2));
  server.getSubmitStatus.mockResolvedValue(verdict(2));
});
afterEach(() => vi.useRealTimers());

const open = async (query = "") => {
  const page = renderPage(<CodeEditorPage />, `/student/classrooms/4/assignments/7/solve${query}`, "/student/classrooms/:classroomId/assignments/:assignmentId/solve");
  await waitFor(() => expect(fake.state.open).not.toBeNull());
  return page;
};
const code = () => fake.state.open?.value;
const type = (text: string) => act(() => {
  const model = fake.state.open!;
  model.value = text;
  model.changed.forEach((f) => f());
});
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const draft = (problemId = 21) => getCodeDraft(7, problemId);
const languageMenu = () => screen.getByRole("combobox");

describe("what the editor opens on", () => {
  it("is the starter code of the first language on a first visit", async () => {
    await open();
    expect(code()).toBe("# python start");
    expect(fake.state.language).toBe("python");
    expect(screen.getByText("About Adding")).toBeInTheDocument();
  });

  it("is the earlier submission, in its language, with its result and grade", async () => {
    server.getMySubmission.mockResolvedValue(earlier);
    await open();
    expect(code()).toBe("submitted()");
    await waitFor(() => expect(fake.state.language).toBe("javascript"));
    expect(screen.getByText("6/10")).toBeInTheDocument();
    expect(screen.getByText("Nice try")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
  });

  it("is an unfinished draft before an earlier submission", async () => {
    server.getMySubmission.mockResolvedValue(earlier);
    saveCodeDraft(7, "draft()", "python", "Homework", 4, 21);
    await open();
    expect(code()).toBe("draft()");
    expect(fake.state.language).toBe("python");
  });

  it("does not show a grade that is not released", async () => {
    server.getMySubmission.mockResolvedValue({ ...earlier, finalScore: null, autoScore: null, gradesReleased: false });
    await open();
    expect(screen.getByText("Grade pending release")).toBeInTheDocument();
  });
});

describe("drafts", () => {
  it("are saved every half minute, once something was typed", async () => {
    await open();
    vi.useFakeTimers();
    type("typed");
    expect(screen.getByText("Unsaved")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(29_000); });
    expect(draft()).toBeNull();
    act(() => { vi.advanceTimersByTime(1_500); });
    expect(draft()).toMatchObject({ code: "typed", language: "python", classroomId: 4, assignmentTitle: "Homework" });
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("are saved when the page is left", async () => {
    const page = await open();
    type("typed");
    page.unmount();
    expect(draft()?.code).toBe("typed");
  });

  it.each([["the tab is closed", "pagehide"], ["the session ends", SESSION_ENDING_EVENT]])("are saved when %s", async (_, event) => {
    await open();
    type("typed");
    act(() => { window.dispatchEvent(new Event(event)); });
    expect(draft()?.code).toBe("typed");
  });

  it("are not saved after signing out, for the next person at this computer", async () => {
    const page = await open();
    type("typed");
    localStorage.removeItem("token");
    page.unmount();
    expect(Object.keys(localStorage).filter((k) => k.startsWith("code-draft"))).toEqual([]);
  });

  it("are not made by only looking", async () => {
    const page = await open();
    page.unmount();
    expect(draft()).toBeNull();
  });

  it("belong to their own problem", async () => {
    server.getAssignmentById.mockResolvedValue({ assignment: two, submissions: null });
    await open();
    type("first");
    fireEvent.click(screen.getByRole("button", { name: /halving/i }));
    await waitFor(() => expect(code()).toBe("# python start"));
    expect(address()).toContain("?problem=22");
    type("second");
    fireEvent.click(screen.getByRole("button", { name: /adding/i }));
    await waitFor(() => expect(code()).toBe("first"));
    expect(draft(22)?.code).toBe("second");
  });
});

describe("changing the language", () => {
  it("keeps what was typed in each", async () => {
    await open();
    type("my python");
    await choose(languageMenu(), /javascript/i);
    expect(code()).toBe("// js start");
    expect(fake.state.language).toBe("javascript");
    type("my js");
    await choose(languageMenu(), /python/i);
    expect(code()).toBe("my python");
    await choose(languageMenu(), /javascript/i);
    expect(code()).toBe("my js");
  });
});

describe("Run", () => {
  it("sends the code on screen and shows the result of each case", async () => {
    server.getRunStatus.mockResolvedValue(verdict(1));
    await open();
    type("mine");
    press("Run");
    expect(await screen.findByText("Accepted")).toBeInTheDocument();
    expect(server.runCode).toHaveBeenCalledWith("mine", "python", one.problem.testCases, "text", 7, 21);
    expect(toast.warning).toHaveBeenCalledWith("1/2 tests passed");
    fireEvent.click(screen.getByRole("button", { name: "Case 2" }));
    expect(screen.getByText("Wrong Answer")).toBeInTheDocument();
    expect(screen.getByText("55")).toBeInTheDocument();
    expect(server.submit).not.toHaveBeenCalled();
  });

  it("works from the keyboard with the language chosen last", async () => {
    await open();
    await choose(languageMenu(), /javascript/i);
    act(() => fake.state.shortcuts.get(1000 | 3)!());
    await waitFor(() => expect(server.runCode).toHaveBeenCalled());
    expect(server.runCode.mock.calls[0].slice(0, 2)).toEqual(["// js start", "javascript"]);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("All 2 tests passed!"));
  });

  it("shows why code did not compile", async () => {
    server.getRunStatus.mockResolvedValue(compileError);
    await open();
    press("Run");
    expect(await screen.findByText("Compilation Failed")).toBeInTheDocument();
    expect(screen.getByText("line 1: oops")).toBeInTheDocument();
  });

  it("says why the server refused, and can be pressed again", async () => {
    server.runCode.mockRejectedValue({ response: { status: 429, data: { message: "Too many runs" } } });
    await open();
    press("Run");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Too many runs"));
    expect(screen.getByRole("button", { name: "Run" })).toBeEnabled();
  });

  it("stops asking for the result once the page is left", async () => {
    server.getRunStatus.mockResolvedValue({ status: "pending" });
    const page = await open();
    press("Run");
    await waitFor(() => expect(server.getRunStatus).toHaveBeenCalled());
    page.unmount();
    await new Promise((r) => setTimeout(r, 20));
    const asked = server.getRunStatus.mock.calls.length;
    await new Promise((r) => setTimeout(r, 30));
    expect(server.getRunStatus.mock.calls.length).toBe(asked);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("Submit", () => {
  it("hands in the code, shows the score and lets go of the draft", async () => {
    server.getRemainingAttempts.mockResolvedValueOnce(2).mockResolvedValue(1);
    server.getSubmitStatus.mockResolvedValue(verdict(2, 1));
    await open();
    expect(await screen.findByText("2 attempts left")).toBeInTheDocument();
    type("final");
    fireEvent.click(document.querySelector(".lucide-save")!.closest("button")!);
    expect(draft()?.code).toBe("final");
    press("Submit");
    expect(await screen.findByText("1 / 3")).toBeInTheDocument();
    expect(server.submit).toHaveBeenCalledWith(7, "final", "python", undefined, 21);
    expect(await screen.findByText("1 attempt left")).toBeInTheDocument();
    expect(draft()).toBeNull();
    expect(screen.getByText("Pending review")).toBeInTheDocument();
    expect(server.getMyProgress).toHaveBeenCalledTimes(2); // The list of problems shows it too.
  });

  it("keeps what was typed while the judge was busy", async () => {
    let answer = (_: unknown) => {};
    server.getSubmitStatus.mockImplementation(() => new Promise((r) => { answer = r; }));
    const page = await open();
    type("handed in");
    press("Submit");
    await waitFor(() => expect(server.getSubmitStatus).toHaveBeenCalled());
    type("typed later");
    await act(async () => { answer(verdict(2)); });
    await screen.findByText("3 / 3");
    page.unmount();
    expect(draft()?.code).toBe("typed later");
  });

  it("asks before replacing an earlier submission", async () => {
    server.getMySubmission.mockResolvedValue(earlier);
    await open();
    press("Submit");
    const question = await screen.findByRole("alertdialog");
    expect(question).toHaveTextContent("graded (6/10)");
    expect(server.submit).not.toHaveBeenCalled();
    fireEvent.click(within(question).getByRole("button", { name: "Submit Again" }));
    await waitFor(() => expect(server.submit).toHaveBeenCalledWith(7, "submitted()", "javascript", undefined, 21));
  });

  it("also asks when the keyboard is used", async () => {
    server.getMySubmission.mockResolvedValue(earlier);
    await open();
    act(() => fake.state.shortcuts.get(1000 | 2000 | 3)!());
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(server.submit).not.toHaveBeenCalled();
  });

  it("keeps the earlier submission, its grade and the draft when the new one does not compile", async () => {
    server.getMySubmission.mockResolvedValue(earlier);
    server.getSubmitStatus.mockResolvedValue(compileError);
    const page = await open();
    type("broken(");
    press("Submit");
    fireEvent.click(await screen.findByRole("button", { name: "Submit Again" }));
    expect(await screen.findByText("Compilation Failed")).toBeInTheDocument();
    expect(screen.getByText("6/10")).toBeInTheDocument();
    page.unmount();
    expect(draft()?.code).toBe("broken(");
  });

  it("is off when no attempts are left", async () => {
    server.getRemainingAttempts.mockResolvedValue(0);
    await open();
    await screen.findByText("0 attempts left");
    expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
    act(() => fake.state.shortcuts.get(1000 | 2000 | 3)!());
    expect(server.submit).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("No submission attempts remaining");
  });

  it("tells a refused submission from one whose result could not be loaded", async () => {
    server.submit.mockRejectedValueOnce({ response: { status: 403, data: { message: "The class is archived" } } });
    server.getSubmitStatus.mockRejectedValue({ response: { status: 404 } });
    await open();
    press("Submit");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("The class is archived"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled());
    press("Submit");
    await waitFor(() => expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining("Your submission was recorded")));
  });
});

describe("a problem with several files", () => {
  beforeEach(() => server.getAssignmentById.mockResolvedValue({ assignment: systems, submissions: null }));

  it("runs, saves and hands in the files the student can change", async () => {
    await open();
    expect(screen.getByText("1 2")).toBeInTheDocument(); // The first case shows before any run.
    type("int main(){}");
    const files = [{ path: "main.c", content: "int main(){}" }];
    press("Run");
    await waitFor(() => expect(server.runSystems).toHaveBeenCalledWith(7, files, 31));
    await waitFor(() => expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled());
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(draft(31)).toMatchObject({ code: "", language: "c", files });
    press("Submit");
    await waitFor(() => expect(server.submit).toHaveBeenCalledWith(7, "", "c", files, 31));
    await waitFor(() => expect(draft(31)).toBeNull());
  });

  it("opens on the draft's files", async () => {
    saveCodeDraft(7, "", "c", "Homework", 4, 31, [{ path: "main.c", content: "draft" }]);
    await open();
    expect(code()).toBe("draft");
  });
});

it("previews as an instructor without recording anything", async () => {
  server.getAssignmentPreview.mockResolvedValue({ assignment: one });
  renderPage(<CodeEditorPage preview />, "/instructor/classrooms/4/assignments/7/preview/solve", "/instructor/classrooms/:classroomId/assignments/:assignmentId/preview/solve");
  await waitFor(() => expect(fake.state.open).not.toBeNull());
  expect(screen.getByText("PREVIEW")).toBeInTheDocument();
  press("Submit");
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Preview: all 2 tests passed 🎉"));
  expect(server.previewGrade).toHaveBeenCalledWith(7, "# python start", "python", undefined, 21);
  for (const f of [server.submit, server.getMySubmission, server.getRemainingAttempts, server.getMyProgress]) expect(f).not.toHaveBeenCalled();
});

it("offers another try when the earlier submission cannot be loaded, instead of starter code", async () => {
  server.getMySubmission.mockRejectedValueOnce(new Error("Network Error")).mockResolvedValue(earlier);
  renderPage(<CodeEditorPage />, "/student/classrooms/4/assignments/7/solve", "/student/classrooms/:classroomId/assignments/:assignmentId/solve");
  fireEvent.click(await screen.findByRole("button", { name: /try again/i }));
  await waitFor(() => expect(code()).toBe("submitted()"));
});

it("goes back to the class when the assignment cannot be opened", async () => {
  server.getAssignmentById.mockRejectedValue({ response: { status: 404, data: { message: "Assignment not found" } } });
  renderPage(<CodeEditorPage />, "/student/classrooms/4/assignments/7/solve", "/student/classrooms/:classroomId/assignments/:assignmentId/solve");
  await waitFor(() => expect(address()).toBe("/student/classrooms/4/view"));
  expect(toast.error).toHaveBeenCalledWith("Assignment not found");
});

it("asks before a reset replaces the student's code", async () => {
  await open();
  type("my work");
  press("Reset code");
  expect(await screen.findByRole("dialog")).toHaveTextContent("replaced with the starter code");
  press("Keep my code");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(code()).toBe("my work");
  press("Reset code");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Reset code" }));
  await waitFor(() => expect(code()).toBe("# python start"));
});
