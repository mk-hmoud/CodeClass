import { describe, expect, it, vi } from "vitest";
import { api } from "./APIclient";
import { updateManualGrade } from "./GradesService";

vi.mock("./APIclient", () => ({ api: { post: vi.fn() } }));

describe("updateManualGrade", () => {
  it("sends the grade for the submission in the address", async () => {
    const grade = { submissionId: 4, finalScore: 7.5, gradingStatus: "graded" };
    vi.mocked(api.post).mockResolvedValue(grade);
    expect(await updateManualGrade({ submissionId: 4, manualScore: 7.5, feedback: "ok" })).toEqual(grade);
    expect(api.post).toHaveBeenCalledWith("/submissions/4/grade", { manualScore: 7.5, feedback: "ok" });
  });
});
