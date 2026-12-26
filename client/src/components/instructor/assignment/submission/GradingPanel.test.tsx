import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderPage } from "@/test/page";
import { FullSubmission } from "@/types/Submission";

const updateManualGrade = vi.hoisted(() => vi.fn());
vi.mock("@/services/GradesService", () => ({ updateManualGrade }));

import GradingPanel from "./GradingPanel";

const pending = { submissionId: 5, autoScore: 40, manualScore: null, finalScore: null, gradingStatus: "pending" } as FullSubmission;
const onSubmitGrade = vi.fn();
const show = (submission: FullSubmission, gradingType: "Manual" | "Hybrid" = "Manual") =>
  renderPage(<GradingPanel submission={submission} gradingType={gradingType} maxScore={100} onSubmitGrade={onSubmitGrade} onShowTests={() => {}} />);
const score = () => screen.getByLabelText(/score \(0–100\)/i);
const type = (value: string) => fireEvent.change(score(), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Save grade" }));

beforeEach(() => {
  vi.clearAllMocks();
  updateManualGrade.mockResolvedValue({ submissionId: 5, finalScore: 87.5, gradingStatus: "graded" });
});

it("keeps the cursor in the score while it is typed, and saves decimals", async () => {
  show(pending);
  const field = score();
  field.focus();
  for (const value of ["8", "87", "87.5"]) type(value);
  expect(score()).toBe(field);
  expect(field).toHaveFocus();
  submit();
  await waitFor(() => expect(onSubmitGrade).toHaveBeenCalledWith(expect.objectContaining({ manualScore: 87.5, finalScore: 87.5 }), false));
  expect(updateManualGrade).toHaveBeenCalledWith({ submissionId: 5, manualScore: 87.5, feedback: "" });
});

it("does not take an empty score for a zero, nor one out of range", async () => {
  show(pending);
  submit();
  expect(await screen.findByText("Enter a score")).toBeInTheDocument();
  type("101");
  expect(await screen.findByText("The score must be between 0 and 100")).toBeInTheDocument();
  submit();
  await waitFor(() => expect(updateManualGrade).not.toHaveBeenCalled());
  type("0");
  submit();
  await waitFor(() => expect(updateManualGrade).toHaveBeenCalledWith(expect.objectContaining({ manualScore: 0 })));
});

it("shows the final hybrid score while the instructor types", () => {
  show(pending, "Hybrid");
  expect(screen.getByText("—/100")).toBeInTheDocument();
  type("75.5");
  expect(screen.getByText("57.75/100")).toBeInTheDocument();
});

it("lets the instructor correct a saved grade, or leave it", async () => {
  show({ ...pending, gradingStatus: "graded", manualScore: 8, finalScore: 8, feedback: "Good" });
  expect(screen.queryByLabelText(/score \(0–100\)/i)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Edit grade" }));
  expect(score()).toHaveValue(8);
  type("1");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(updateManualGrade).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Edit grade" }));
  expect(score()).toHaveValue(8);
  type("87.5");
  fireEvent.click(screen.getByRole("button", { name: "Save grade" }));
  await waitFor(() => expect(updateManualGrade).toHaveBeenCalledWith({ submissionId: 5, manualScore: 87.5, feedback: "Good" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Edit grade" })).toBeInTheDocument());
});

it("goes on to the next submission only when asked", async () => {
  renderPage(<GradingPanel submission={pending} gradingType="Manual" maxScore={100} hasNext onSubmitGrade={onSubmitGrade} onShowTests={() => {}} />);
  type("50");
  fireEvent.click(screen.getByRole("button", { name: "Save and next" }));
  await waitFor(() => expect(onSubmitGrade).toHaveBeenCalledWith(expect.objectContaining({ manualScore: 50 }), true));
});
