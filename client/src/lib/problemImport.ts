import { GeneratedProblemDraft } from "@/services/ProblemService";

/**
 * The import format for authoring problems outside the app (by hand, or with the
 * instructor's own LLM). It deliberately mirrors the AI-draft shape so an import
 * drops straight into the same review-and-save panel as "Draft a set".
 *
 * A file is either an array of problems, or `{ "problems": [ ... ] }`. All
 * problems in one import must be the same kind (all standard, or all systems) —
 * the review panel edits one kind at a time, same as a generated set.
 */

export type ImportKind = "standard" | "systems";

export interface ParsedImport {
  kind: ImportKind;
  /** Inferred once for the set (standard only): 'sql' if any problem declares it. */
  outputType: "text" | "sql";
  problems: GeneratedProblemDraft[];
}

/** A compact, copy-pasteable example instructors can hand to their own LLM. */
export const IMPORT_TEMPLATE = `{
  "problems": [
    {
      "title": "Sum two integers",
      "description": "Read two integers from stdin and print their sum.\\n\\n## Input\\nTwo integers separated by a space.\\n\\n## Output\\nTheir sum.",
      "tags": "math, warmup",
      "outputType": "text",
      "runtime": "standard",
      "testCases": [
        { "input": "2 3", "expectedOutput": "5", "isPublic": true },
        { "input": "-4 10", "expectedOutput": "6", "isPublic": false }
      ]
    }
  ]
}

// Systems (C) problems instead use:
// {
//   "title": "...", "description": "...", "runtime": "systems",
//   "systems": {
//     "buildCommand": "gcc main.c -o app",
//     "entrypoint": "./app",
//     "files": [ { "path": "main.c", "content": "...", "role": "template" } ],
//     "testCases": [ { "stdin": "", "env": "KEY=VALUE", "expectedOutput": "...", "isPublic": true, "compare": "exact" } ]
//   }
// }`;

/** A ready prompt the instructor can paste into any LLM to get valid output. */
export const IMPORT_LLM_PROMPT = `Produce programming exercises as a single JSON object of the form {"problems":[...]}. Each problem has: "title" (string), "description" (Markdown string), optional "tags"/"prerequisites"/"learning_outcomes" (strings), "outputType" ("text" or "sql"), "runtime" ("standard"), and "testCases" (array of {"input": string, "expectedOutput": string, "isPublic": boolean} where input is stdin and expectedOutput is the exact stdout). Return ONLY the JSON, no prose.`;

const asString = (v: unknown): string => (v == null ? "" : String(v));

/** env may be given as an object ({KEY: VALUE}) or as KEY=VALUE lines; the
 *  review panel's systems editor wants the line form. */
const envToLines = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object") {
    return Object.entries(v as Record<string, unknown>)
      .map(([k, val]) => `${k}=${asString(val)}`)
      .join("\n");
  }
  return "";
};

const coerceStandardTests = (raw: unknown) =>
  (Array.isArray(raw) ? raw : [])
    .filter((t): t is Record<string, unknown> => typeof t === "object" && t !== null)
    .map((t) => ({
      input: asString(t.input),
      expectedOutput: asString(t.expectedOutput),
      isPublic: t.isPublic === true,
    }));

const coerceSystems = (raw: unknown): GeneratedProblemDraft["systems"] | null => {
  if (typeof raw !== "object" || raw === null) return null;
  const s = raw as Record<string, unknown>;
  const files = (Array.isArray(s.files) ? s.files : [])
    .filter((f): f is Record<string, unknown> => typeof f === "object" && f !== null)
    .map((f) => ({
      path: asString(f.path),
      content: asString(f.content),
      role: (f.role === "readonly" || f.role === "hidden" ? f.role : "template") as
        | "template"
        | "readonly"
        | "hidden",
    }));
  const testCases = (Array.isArray(s.testCases) ? s.testCases : [])
    .filter((t): t is Record<string, unknown> => typeof t === "object" && t !== null)
    .map((t) => ({
      stdin: asString(t.stdin),
      env: envToLines(t.env),
      expectedOutput: asString(t.expectedOutput),
      isPublic: t.isPublic === true,
      compare: (t.compare === "unordered" ? "unordered" : "exact") as "exact" | "unordered",
    }));
  return {
    buildCommand: asString(s.buildCommand),
    entrypoint: asString(s.entrypoint),
    files,
    testCases,
  };
};

/**
 * Parse and validate an import. Returns the problems in the file's order, or an
 * `error` string describing the first problem found. Enforces a single kind.
 */
export const parseProblemImport = (text: string): ParsedImport | { error: string } => {
  const trimmed = text.trim();
  if (!trimmed) return { error: "Paste or upload some JSON first." };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { error: "That isn't valid JSON. Check for a trailing comma or an unquoted field." };
  }

  const rawList =
    Array.isArray(parsed) ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { problems?: unknown }).problems)
      ? (parsed as { problems: unknown[] }).problems
      : null;
  if (!rawList) return { error: 'Expected a JSON array of problems, or an object with a "problems" array.' };
  if (rawList.length === 0) return { error: "The file has no problems in it." };

  const problems: GeneratedProblemDraft[] = [];
  let kind: ImportKind | null = null;
  let outputType: "text" | "sql" = "text";

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (typeof item !== "object" || item === null) return { error: `Problem ${i + 1} isn't an object.` };
    const p = item as Record<string, unknown>;

    const title = asString(p.title).trim();
    const description = asString(p.description).trim();
    if (!title) return { error: `Problem ${i + 1} is missing a title.` };
    if (!description) return { error: `Problem ${i + 1} ("${title}") is missing a description.` };

    const itemKind: ImportKind =
      p.runtime === "systems" || (p.systems != null && p.runtime == null) ? "systems" : "standard";
    if (kind === null) kind = itemKind;
    else if (kind !== itemKind) {
      return { error: `Mixed problem kinds — problem ${i + 1} is ${itemKind}, but the set started as ${kind}. Import standard and systems problems separately.` };
    }

    if (itemKind === "systems") {
      const systems = coerceSystems(p.systems);
      if (!systems) return { error: `Problem ${i + 1} ("${title}") is marked systems but has no "systems" object.` };
      if (!systems.files.some((f) => f.role === "template")) {
        return { error: `Problem ${i + 1} ("${title}") needs at least one template (editable) file.` };
      }
      problems.push({ title, description, systems });
    } else {
      if (p.outputType === "sql") outputType = "sql";
      problems.push({ title, description, testCases: coerceStandardTests(p.testCases) });
    }
  }

  return { kind: kind ?? "standard", outputType, problems };
};
