import { describe, expect, it, vi } from "vitest";
import apiClient from "./APIclient";
import { updateManualGrade } from "./GradesService";

vi.mock("./APIclient", () => ({ default: { post: vi.fn() } }));

describe("updateManualGrade", () => {
  it("returns the grade itself, not the response envelope", async () => {
    const grade = { submissionId: 4, finalScore: 7.5, gradingStatus: "graded" };
    vi.mocked(apiClient.post).mockResolvedValue({ data: { success: true, data: grade } });
    expect(await updateManualGrade({ submissionId: 4, manualScore: 7.5, feedback: "ok" })).toEqual(grade);
  });
});
