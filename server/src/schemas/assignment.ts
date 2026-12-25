import { z } from 'zod';
import { id, NAME_LENGTH, optionalDate, optionalText } from '../utils/input';

export const MAX_POINTS = 100000;

const points = (label: string) => {
  const message = `${label} must be a whole number from 0 to ${MAX_POINTS}.`;
  return z.number({ message }).int(message).min(0, message).max(MAX_POINTS, message);
};

const LIMIT = 'The submission limit must be a whole number above 0.';

const languages = z.array(z.object({ languageId: id('language'), initial_code: optionalText('The starter code') })).nullish();

export const newAssignment = z.object({
  classroomId: id('classroom'),
  /** The ordered problem set. Without it, the assignment has the one `problemId`. */
  problems: z
    .array(
      z.object({
        problemId: id('problem'),
        points: points("Each problem's points").nullish(),
        position: z.number().int().min(0).max(1000).nullish(),
        languages,
        /** Older clients: a single library instead of libraryIds. */
        libraryId: id('library').nullish(),
        /** Helper-code libraries, in link order. */
        libraryIds: z.array(id('library')).nullish(),
      })
    )
    .nullish(),
  problemId: id('problem').nullish(),
  title: optionalText('The title', NAME_LENGTH),
  description: optionalText('The description'),
  points: points('Points').nullish(),
  grading_method: z.enum(['Automatic', 'Manual', 'Hybrid'], { message: 'Choose a grading method.' }),
  max_submissions: z.number({ message: LIMIT }).int(LIMIT).positive(LIMIT).max(2147483647, LIMIT).nullish(),
  publish_date: optionalDate('The publish date'),
  due_date: optionalDate('The due date'),
  grade_release_mode: z.enum(['immediate', 'on_deadline', 'manual'], { message: 'Choose when grades are released.' }).nullish(),
  libraryId: id('library').nullish(),
  groupId: id('group').nullish(),
  testCaseOverrides: z
    .array(
      z.object({ testCaseId: id('test case'), input: optionalText('A test input'), expectedOutput: optionalText('An expected output') })
    )
    .nullish(),
  languages,
}).refine((a) => a.problems?.length || a.problemId, 'Choose at least one problem.');
export type NewAssignment = z.output<typeof newAssignment>;

export const manualGrade = z.object({
  manualScore: z.number({ message: 'manualScore must be a number' }).finite(),
  feedback: optionalText('The feedback'),
});

export const exportOptions = z.object({ includeFields: z.array(z.string()).nullish() });
