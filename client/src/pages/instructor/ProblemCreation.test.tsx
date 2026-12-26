import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { address, choose, renderPage } from "@/test/page";

const problems = vi.hoisted(() => ({
  createProblem: vi.fn(), suggestTestCases: vi.fn(), generateProblemDraft: vi.fn(), getAiStatus: vi.fn(),
}));
vi.mock("@/services/ProblemService", () => problems);
vi.mock("@/services/SchemaLibraryService", () => ({
  getSchemaLibraries: async () => [{ schemaLibraryId: 8, name: "Shop", setupSql: "CREATE TABLE shop(id INT);" }],
}));
const judge = vi.hoisted(() => ({ runCode: vi.fn(), getRunStatus: vi.fn() }));
vi.mock("@/services/JudgeService", () => judge);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock("@/services/ExportService", () => ({ downloadBlob }));

import ProblemCreation from "./ProblemCreation";

beforeEach(() => {
  vi.clearAllMocks();
  problems.getAiStatus.mockResolvedValue(true);
  problems.createProblem.mockResolvedValue({ problemId: 1 });
});

const open = async () => { renderPage(<ProblemCreation />, "/new", "/new"); await screen.findByRole("button", { name: "Draft with AI" }); };
const set = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const describeIt = () => {
  set(screen.getByLabelText(/^title/i), "Sum");
  set(screen.getByPlaceholderText(/detailed problem description/i), "Add them");
};
const inputs = () => screen.queryAllByLabelText("Input").map((e) => (e as HTMLTextAreaElement).value);
const outputs = () => screen.queryAllByLabelText(/expected output/i).map((e) => (e as HTMLTextAreaElement).value);
const saved = async () => {
  await waitFor(() => expect(problems.createProblem).toHaveBeenCalled());
  return problems.createProblem.mock.calls[0][0];
};
const suggestions = [
  { input: "a", expectedOutput: "A", isPublic: true, rationale: "small" },
  { input: "b", expectedOutput: "B", isPublic: false, rationale: "big" },
];

describe("test cases", () => {
  it("are saved as they are on screen after adding, copying and removing", async () => {
    await open();
    describeIt();
    set(screen.getByLabelText("Input"), "1");
    set(screen.getByLabelText(/expected output/i), "one");
    fireEvent.click(screen.getByLabelText(/make this test case visible/i));
    press("Add Test Case");
    set(screen.getAllByLabelText("Input")[1], "2");
    set(screen.getAllByLabelText(/expected output/i)[1], "two");
    fireEvent.click(screen.getAllByTitle("Duplicate this test case")[0]);
    expect(inputs()).toEqual(["1", "1", "2"]);
    set(screen.getAllByLabelText("Input")[1], "copy");
    fireEvent.click(screen.getAllByTitle("Remove this test case")[0]);
    expect(inputs()).toEqual(["copy", "2"]);
    press("Create Problem");
    expect(await saved()).toMatchObject({
      title: "Sum", description: "Add them", outputType: "text",
      testCases: [{ input: "copy", expectedOutput: "one", isPublic: true }, { input: "2", expectedOutput: "two", isPublic: false }],
    });
    await waitFor(() => expect(address()).toBe("/instructor/dashboard"));
  });

  it("need an expected output, and there is always at least one", async () => {
    await open();
    describeIt();
    fireEvent.click(screen.getByTitle("Remove this test case"));
    expect(toast.error).toHaveBeenCalledWith("At least one test case is required");
    press("Create Problem");
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Please provide expected output for all test cases"));
    expect(problems.createProblem).not.toHaveBeenCalled();
  });

  it("can be folded, showing one line each", async () => {
    await open();
    set(screen.getByLabelText("Input"), "1\n2");
    set(screen.getByLabelText(/expected output/i), "3");
    press(/Test Case #1/);
    expect(screen.queryByLabelText("Input")).toBeNull();
    expect(screen.getByText("1 → 3")).toBeInTheDocument();
    press("Add Test Case");
    press("Collapse all");
    expect(screen.queryByLabelText("Input")).toBeNull();
    press("Expand all");
    expect(inputs()).toEqual(["1\n2", ""]);
  });

  it("come from a file, in place of the empty first one, and can be exported", async () => {
    await open();
    const input = document.querySelector('input[accept*=".csv"]')!; // The description has one for pictures.
    fireEvent.change(input, { target: { files: [new File(['input,expected,public\n1,one,true\n2,two,false'], "t.csv")] } });
    await screen.findByText("1 → one");
    expect(screen.getByText("2 total")).toBeInTheDocument();
    press("Export");
    const [blob, name] = downloadBlob.mock.calls[0];
    expect(name).toBe("problem_test_cases.json");
    expect(JSON.parse(await (blob as Blob).text())).toEqual([
      { input: "1", expectedOutput: "one", isPublic: true }, { input: "2", expectedOutput: "two", isPublic: false },
    ]);
    fireEvent.change(input, { target: { files: [new File(["{"], "t.json")] } });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("File is not valid JSON."));
  });
});

describe("SQL problems", () => {
  const sql = async () => {
    await open();
    describeIt();
    await choose(screen.getByRole("combobox"), /^SQL/);
  };

  it("make the expected result from a query on the schema library", async () => {
    judge.runCode.mockResolvedValue({ jobId: "j" });
    judge.getRunStatus.mockResolvedValue({ status: "completed", testResults: [{ status: "failed", actual: "id\n1" }] });
    await sql();
    press("Generate Expected Output");
    expect(toast.error).toHaveBeenCalledWith("Enter a reference query first");
    fireEvent.click(screen.getByLabelText("Use a schema library"));
    await choose(screen.getAllByRole("combobox")[1], "Shop");
    expect(screen.getByText("CREATE TABLE shop(id INT);")).toBeInTheDocument();
    set(screen.getByLabelText(/reference query/i), "SELECT 1");
    press("Generate Expected Output");
    await waitFor(() => expect(screen.getByLabelText(/expected result/i)).toHaveValue("id\n1"), { timeout: 3000 });
    expect(judge.runCode.mock.calls[0].slice(0, 2)).toEqual(["SELECT 1", "sql"]);
    expect(judge.runCode.mock.calls[0][2][0].input).toBe("CREATE TABLE shop(id INT);");
    press("Create Problem");
    expect(await saved()).toMatchObject({ outputType: "text", testCases: [{ input: "", expectedOutput: "id\n1", schemaLibraryId: 8 }] });
  });

  it("keep what is typed while the query runs", async () => {
    judge.runCode.mockResolvedValue({ jobId: "j" });
    judge.getRunStatus.mockResolvedValue({ status: "completed", testResults: [{ status: "failed", actual: "made" }] });
    await sql();
    set(screen.getByLabelText(/reference query/i), "SELECT 1");
    press("Generate Expected Output");
    set(screen.getByLabelText(/setup sql/i), "typed meanwhile");
    press(/Test Case #1/); // Folding it does not stop the query.
    await screen.findByText("typed meanwhile → made", {}, { timeout: 3000 });
    press(/Test Case #1/);
    await waitFor(() => expect(screen.getByLabelText(/expected result/i)).toHaveValue("made"));
    expect(screen.getByLabelText(/setup sql/i)).toHaveValue("typed meanwhile");
  });

  it("drop the library again for one-off SQL", async () => {
    await sql();
    fireEvent.click(screen.getByLabelText("Use a schema library"));
    await choose(screen.getAllByRole("combobox")[1], "Shop");
    fireEvent.click(screen.getByLabelText("Write one-off SQL"));
    set(screen.getByLabelText(/setup sql/i), "CREATE TABLE t(x INT);");
    set(screen.getByLabelText(/expected result/i), "x");
    press("Create Problem");
    expect((await saved()).testCases).toEqual([{ input: "CREATE TABLE t(x INT);", expectedOutput: "x", isPublic: false, schemaLibraryId: null }]);
  });
});

it("does not save the schema library once the problem is no longer SQL", async () => {
  await open();
  describeIt();
  await choose(screen.getByRole("combobox"), /^SQL/);
  fireEvent.click(screen.getByLabelText("Use a schema library"));
  await choose(screen.getAllByRole("combobox")[1], "Shop");
  await choose(screen.getAllByRole("combobox")[0], /^Text/);
  set(screen.getByLabelText("Input"), "1");
  set(screen.getByLabelText(/expected output/i), "1");
  press("Create Problem");
  expect((await saved()).testCases[0].schemaLibraryId).toBeUndefined();
});

it("saves an image problem without expected outputs", async () => {
  await open();
  describeIt();
  await choose(screen.getByRole("combobox"), /^Image/);
  expect(screen.getByLabelText(/expected output/i)).toBeDisabled();
  press("Create Problem");
  expect((await saved()).outputType).toBe("image");
});

it("adds only the AI test cases that are picked", async () => {
  problems.suggestTestCases.mockRejectedValueOnce({ response: { status: 503, data: {} } }).mockResolvedValue(suggestions);
  await open();
  press("Suggest with AI");
  let dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Generate" }));
  expect(await dialog.findByText(/add a problem title and description first/i)).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  describeIt();
  set(screen.getByLabelText("Input"), "mine");
  press("Suggest with AI");
  dialog = within(await screen.findByRole("dialog"));
  set(dialog.getByLabelText("How many"), "99");
  fireEvent.click(dialog.getByRole("button", { name: "Generate" }));
  expect(await dialog.findByText(/aren't configured/i)).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Generate" }));
  await dialog.findByText("small");
  expect(problems.suggestTestCases).toHaveBeenLastCalledWith({ title: "Sum", description: "Add them", outputType: "text", count: 12, existingInputs: ["mine"] });
  fireEvent.click(dialog.getAllByRole("checkbox")[0]);
  fireEvent.click(dialog.getByRole("button", { name: "Add selected (1)" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByText("b → B")).toBeInTheDocument();
  expect(inputs()).toEqual(["mine"]);
});

it("fills the form from an AI draft, after changes to it", async () => {
  problems.generateProblemDraft.mockResolvedValue({ title: "Drafted", description: "Long text", testCases: suggestions });
  await open();
  press("Draft with AI");
  const dialog = within(await screen.findByRole("dialog"));
  set(dialog.getByLabelText(/what should the problem be about/i), "sums");
  fireEvent.click(dialog.getByRole("button", { name: "Generate" }));
  set(await dialog.findByLabelText("Title"), "Better");
  fireEvent.click(dialog.getByRole("button", { name: "Apply to form" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(problems.generateProblemDraft).toHaveBeenCalledWith({ brief: "sums", outputType: "text", kind: "standard", includeTestCases: true, testCaseCount: 5 });
  expect(screen.getByText("a → A")).toBeInTheDocument();
  press("Expand all");
  expect(outputs()).toEqual(["A", "B"]);
  press("Create Problem");
  expect(await saved()).toMatchObject({ title: "Better", description: "Long text", testCases: [{ input: "a", isPublic: true }, { input: "b", isPublic: false }] });
});

it("drafts and saves a systems problem", async () => {
  problems.generateProblemDraft.mockResolvedValue({
    title: "Pipes", description: "Use pipe()",
    systems: { buildCommand: "make", entrypoint: "./p", files: [{ path: "p.c", content: "x", role: "template" }], testCases: [{ stdin: "i", env: "A=1", expectedOutput: "o", isPublic: true, compare: "exact" }] },
  });
  await open();
  press("Systems (C)");
  press("Draft with AI");
  const dialog = within(await screen.findByRole("dialog"));
  set(dialog.getByLabelText(/what should the problem be about/i), "pipes");
  fireEvent.click(dialog.getByRole("button", { name: "Generate" }));
  fireEvent.click(await dialog.findByRole("button", { name: "Apply to form" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Create Problem");
  expect(await saved()).toMatchObject({
    title: "Pipes", runtime: "systems", buildCommand: "make", entrypoint: "./p",
    files: [{ path: "p.c", content: "x", role: "template" }], testCases: [{ stdin: "i", env: { A: "1" }, expectedOutput: "o" }],
  });
});

it("stays on the page and says why saving failed", async () => {
  problems.createProblem.mockRejectedValue({ response: { status: 400, data: { message: "Title taken" } } });
  await open();
  describeIt();
  set(screen.getByLabelText(/expected output/i), "1");
  press("Create Problem");
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Title taken"));
  expect(address()).toBe("/new");
});

describe("leaving the page", () => {
  beforeEach(() => localStorage.setItem("token", "t"));

  it("asks first once something was typed, also in a test case", async () => {
    await open();
    set(screen.getByLabelText("Input"), "1");
    press("Back to Dashboard");
    expect(await screen.findByRole("dialog")).toHaveTextContent("Leave without saving?");
    press("Stay here");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(address()).toBe("/new");
    expect(inputs()).toEqual(["1"]);
    press("Back to Dashboard");
    fireEvent.click(await screen.findByRole("button", { name: "Leave page" }));
    await waitFor(() => expect(address()).toBe("/instructor/dashboard"));
  });

  it("does not ask after saving", async () => {
    await open();
    describeIt();
    set(screen.getByLabelText(/expected output/i), "1");
    press("Create Problem");
    await waitFor(() => expect(address()).toBe("/instructor/dashboard"));
  });

  it("does not ask when nothing was typed", async () => {
    await open();
    press("Back to Dashboard");
    await waitFor(() => expect(address()).toBe("/instructor/dashboard"));
  });
});
