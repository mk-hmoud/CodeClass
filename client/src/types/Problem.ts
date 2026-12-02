import { TestCase } from "./TestCase";

export interface Problem {
  problemId: number;
  instructor: string; //?
  title: string;
  description: string;
  prerequisites?: string;
  learning_outcomes?: string;
  tags?: string;
  createdAt: Date;
  testCases: TestCase[];
  outputType?: "text" | "image";
  // Systems problems
  runtime?: "standard" | "systems";
  buildCommand?: string;
  entrypoint?: string;
  files?: ProblemFile[];
  /** Collections (by id) this problem belongs to (instructor dashboard list). */
  collectionIds?: number[];
}

export interface ProblemFile {
  path: string;
  content: string;
  role: "template" | "readonly" | "hidden";
}
