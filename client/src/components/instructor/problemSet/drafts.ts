import { SystemsDraft } from "@/pages/instructor/SystemsAuthoring";
import { GeneratedProblemDraft } from "@/services/ProblemService";

export type Kind = "standard" | "systems";
export interface TestDraft { input: string; expectedOutput: string; isPublic: boolean }

/** One problem of a set, while the instructor is changing it. */
export interface ProblemDraft {
  id: number;
  title: string;
  description: string;
  testCases: TestDraft[];     // standard
  systems?: SystemsDraft;     // what the systems editor starts from; edits live there
  /** Goes up on regenerate, so that the systems editor starts again. */
  rev: number;
}

/** What to ask the AI for. */
export interface SetRequest {
  brief: string;
  count: number;
  kind: Kind;
  outputType: "text" | "sql";
}

/** The part of a problem from the AI or a file that can be changed. */
export const editable = (d: GeneratedProblemDraft, kind: Kind): Omit<ProblemDraft, "id" | "rev"> => ({
  title: d.title,
  description: d.description,
  testCases: kind === "standard"
    ? (d.testCases ?? []).map((t) => ({
        input: t.input ?? "",
        expectedOutput: t.expectedOutput ?? "",
        isPublic: t.isPublic === true,
      }))
    : [],
  systems: kind === "systems" ? d.systems : undefined,
});

let lastId = 0;
export const toDraft = (d: GeneratedProblemDraft, kind: Kind): ProblemDraft => ({ ...editable(d, kind), id: ++lastId, rev: 0 });
