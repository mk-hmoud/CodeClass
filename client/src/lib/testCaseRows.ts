import { SchemaLibrary } from "@/types/SchemaLibrary";
import { TestCase } from "@/types/TestCase";

/** What an author can choose. "sql" only words the fields differently and offers
 *  the reference query: SQL results are stored and compared as text. */
export type OutputKind = "text" | "image" | "sql";

/** One test case on the problem page, with what only the page needs to know. */
export interface TestCaseRow {
  /** Keeps a row itself while others are added and removed around it. */
  id: number;
  input: string;
  expectedOutput: string;
  isPublic: boolean;
  schemaLibraryId?: number | null;
  /** Shows one line instead of the fields. */
  collapsed: boolean;
  /** SQL: whether the setup comes from a schema library or is written here. */
  setupSource: "library" | "oneoff";
  /** SQL: only used to make the expected output. Not saved. */
  refQuery: string;
}

let lastId = 0;

export const newRow = (values: Partial<Omit<TestCaseRow, "id">> = {}): TestCaseRow => ({
  input: "",
  expectedOutput: "",
  isPublic: false,
  collapsed: false,
  setupSource: "oneoff",
  refQuery: "",
  ...values,
  id: ++lastId,
});

/** Adds a batch (from a file or the AI), collapsed so that a long list stays
 *  easy to scan. A single empty row is replaced instead of left on top. */
export const appendRows = (
  rows: TestCaseRow[],
  batch: Pick<TestCase, "input" | "expectedOutput" | "isPublic">[]
): TestCaseRow[] => {
  const untouched = rows.length === 1 && !rows[0].input && !rows[0].expectedOutput;
  const added = batch.map(({ input = "", expectedOutput = "", isPublic }) =>
    newRow({ input, expectedOutput, isPublic, collapsed: true }));
  return untouched ? added : [...rows, ...added];
};

/** The part of a row that is saved with the problem. Only SQL uses a library. */
export const toTestCase = ({ input, expectedOutput, isPublic, schemaLibraryId }: TestCaseRow, kind: OutputKind): TestCase =>
  ({ input, expectedOutput, isPublic, schemaLibraryId: kind === "sql" ? schemaLibraryId : undefined });

/** The SQL that sets up the tables for a row. */
export const setupSqlOf = (row: TestCaseRow, libraries: SchemaLibrary[]): string =>
  row.setupSource === "library"
    ? libraries.find((l) => l.schemaLibraryId === row.schemaLibraryId)?.setupSql ?? ""
    : row.input;
