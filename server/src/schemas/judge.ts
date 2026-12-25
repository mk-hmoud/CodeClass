import { z } from 'zod';
import { areValidStudentFiles } from '../services/systems/runnerJob';
import { id, optionalText, requiredText, text } from '../utils/input';

/** Each test case may take seconds, and Run takes them from the request. */
const MAX_RUN_TEST_CASES = 50;
const MAX_CODE_LENGTH = 10000;

const files = z
  .array(z.object({ path: z.string(), content: text('A file') }), { message: 'Expected a list of files.' })
  .refine(areValidStudentFiles, 'Invalid file name. Use plain names such as main.c or src/util.c.');

const runTestCase = z.object({
  testCaseId: z.number().nullish(),
  input: z.string().nullish(),
  expectedOutput: z.string().nullish(),
  isPublic: z.boolean().nullish(),
});

export const systemsRun = z.object({
  assignmentId: id('assignment'),
  problemId: id('problem').nullish(),
  files,
});

export const codeRun = z.object({
  code: requiredText('Code'),
  language: requiredText('A language'),
  testCases: z.array(runTestCase, { message: 'Expected a list of test cases.' }).max(MAX_RUN_TEST_CASES, `Run accepts at most ${MAX_RUN_TEST_CASES} test cases`),
  outputType: z.enum(['text', 'image']).nullish(),
  /** Without one, the code runs on its own, without library code. */
  assignmentId: id('assignment').nullish(),
  problemId: id('problem').nullish(),
}).refine((run) => run.code.length <= MAX_CODE_LENGTH, 'Code too long');

/** An answer to grade: code, or files for a systems problem. */
export const answer = z.object({
  assignmentId: id('assignment'),
  /** Which problem in the assignment; the first one when left out. */
  problemId: id('problem').nullish(),
  code: optionalText('The code'),
  language: requiredText('A language'),
  files: files.nullish(),
}).refine((a) => a.code || a.files?.length, 'There is nothing to submit yet.');
export type Answer = z.output<typeof answer>;
