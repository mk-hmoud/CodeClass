import { z } from 'zod';
import { id, NAME_LENGTH, optionalText, requiredText } from '../utils/input';

const outputType = z.enum(['text', 'image'], { message: 'The output type must be text or image.' });

const testCase = z.object({
  /** On an edited problem: which one this was. Unknown numbers are new ones. */
  testCaseId: z.number().nullish(),
  input: optionalText('A test input'),
  expectedOutput: optionalText('An expected output'),
  isPublic: z.boolean().nullish(),
  schemaLibraryId: id('schema library').nullish(),
  // Systems problems
  stdin: optionalText('The standard input'),
  env: z.record(z.string()).nullish(),
  compare: z.enum(['exact', 'unordered', 'regex']).nullish(),
});

const problemFile = z.object({
  path: requiredText('A file name', NAME_LENGTH),
  content: optionalText('A file'),
  role: z.enum(['template', 'readonly', 'hidden']).nullish(),
});

const problemText = {
  title: requiredText('A title', NAME_LENGTH),
  description: requiredText('A description'),
  prerequisites: optionalText('The prerequisites'),
  learning_outcomes: optionalText('The learning outcomes'),
  tags: optionalText('The tags'),
  outputType: outputType.nullish(),
};

export const newProblem = z.object({
  ...problemText,
  testCases: z.array(testCase).nullish(),
  runtime: z.enum(['standard', 'systems']).nullish(),
  buildCommand: optionalText('The build command'),
  entrypoint: optionalText('The entry point'),
  files: z
    .array(problemFile)
    .refine((files) => new Set(files.map((f) => f.path)).size === files.length, 'Two files have the same name.')
    .nullish(),
});
export type NewProblem = z.output<typeof newProblem>;

/** The runtime, build command and files are fixed once a problem exists. */
export const problemEdit = z.object({ ...problemText, testCases: z.array(testCase).nullish() });
export type ProblemEdit = z.output<typeof problemEdit>;

// ── AI drafting. Counts are brought into range by the service. ────────────────

const count = z.number().int().optional();
const kind = z.enum(['standard', 'systems']).default('standard');
const aiOutputType = z.string().max(20).optional();

export const testCaseWish = z.object({
  title: requiredText('A title'),
  description: requiredText('A description'),
  outputType: aiOutputType,
  count,
  existingInputs: z.array(z.string()).optional(),
});

const brief = requiredText('A description of what you want');

export const problemWish = z.object({ brief, outputType: aiOutputType, kind, includeTestCases: z.boolean().default(false), testCaseCount: count });

export const problemSetWish = z.object({ brief, outputType: aiOutputType, kind, count });
