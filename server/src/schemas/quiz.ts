import { z } from 'zod';
import { id, NAME_LENGTH, optionalDate, optionalText, requiredText } from '../utils/input';

const problems = z.array(
  z.object({ problemId: id('problem'), points: z.number().int().min(0).max(999), problemOrder: z.number().int().min(0).max(1000) }),
  { message: 'Choose at least one problem.' }
).refine((list) => new Set(list.map((p) => p.problemId)).size === list.length, 'A quiz can have each problem once.');

const quizText = {
  title: requiredText('A title', NAME_LENGTH),
  description: optionalText('The description'),
  time_limit_minutes: z.number({ message: 'The time limit must be a number of minutes.' }).int().positive().max(100000).nullish(),
  startDate: optionalDate('The start date'),
  endDate: optionalDate('The end date'),
  shuffleProblems: z.boolean().default(false),
};

export const newQuiz = z.object({ ...quizText, classroomId: id('classroom'), problems: problems.refine((list) => list.length > 0, 'Choose at least one problem.') });
export type NewQuiz = z.output<typeof newQuiz>;

export const quizEdit = z.object({ ...quizText, problems: problems.nullish() });
export type QuizEdit = z.output<typeof quizEdit>;

export const quizAnswer = z.object({
  code: requiredText('Code', 10000),
  languageId: id('language'),
});
