import logger from '../config/logger';
import { createProblem, deleteProblem, getProblemById, getProblemsByInstructor, getProblemUses, updateProblem } from '../models/ProblemModel';
import { newProblem, problemEdit, problemSetWish, problemWish, testCaseWish } from '../schemas/problem';
import { generateProblemDraft, generateProblemSet, isAiConfigured, suggestTestCases } from '../services/ai/testCaseSuggester';
import { conflict, HttpError, notFound, orAnswer } from '../utils/errors';
import { handler } from '../utils/handler';
import { bodyOf } from '../utils/input';

export const createProblemController = handler('Failed to create problem', async (req, res) => {
  const result = await createProblem(req.user!.role_id, bodyOf(req, newProblem));
  logger.info({ fn: 'createProblem', problemId: result.problemId }, `Problem created with ID: ${result.problemId}`);
  res.status(201).json({ success: true, data: result });
});

export const getProblemByIdController = handler('Failed to fetch problem', async (req, res) => {
  const problem = await getProblemById(Number(req.params.problemId));
  if (!problem) throw notFound('Problem not found');
  res.json({ success: true, data: problem });
});

export const getProblemsController = handler('Failed to fetch problems', async (req, res) => {
  res.json({ success: true, data: await getProblemsByInstructor(req.user!.role_id) });
});

export const updateProblemController = handler('Failed to update problem', async (req, res) => {
  res.json({ success: true, data: await updateProblem(Number(req.params.problemId), bodyOf(req, problemEdit)) });
});

export const deleteProblemController = handler('Failed to delete problem', async (req, res) => {
  const problemId = Number(req.params.problemId);
  // Deleting it would take the students' submissions for it along.
  const uses = await getProblemUses(problemId);
  if (uses.length > 0) {
    const shown = uses.slice(0, 3).map((t) => `"${t}"`).join(', ') + (uses.length > 3 ? ` and ${uses.length - 3} more` : '');
    throw conflict(`This problem is used in ${shown}. Delete those first; that also deletes the submissions made there.`);
  }
  await deleteProblem(problemId);
  logger.info({ fn: 'deleteProblem', problemId }, `Deleted problem ID: ${problemId}`);
  res.json({ success: true, message: 'Problem deleted successfully' });
});

// ── AI drafting ───────────────────────────────────────────────────────────────

export const suggestTestCasesController = handler('Failed to suggest test cases', async (req, res) => {
  const wish = bodyOf(req, testCaseWish);
  const suggestions = await orAnswer(502, 'The AI provider could not generate suggestions right now. Please try again.', () =>
    suggestTestCases(wish)
  );
  res.json({ success: true, data: suggestions });
});

export const generateProblemController = handler('Failed to draft a problem', async (req, res) => {
  const wish = bodyOf(req, problemWish);
  const draft = await orAnswer(502, 'The AI provider could not draft a problem right now. Please try again.', () =>
    generateProblemDraft(wish)
  );
  if (!draft) throw new HttpError(502, "The AI didn't return a usable problem. Try again, or add detail to your description.");
  res.json({ success: true, data: draft });
});

export const generateProblemSetController = handler('Failed to draft a set', async (req, res) => {
  const wish = bodyOf(req, problemSetWish);
  const problems = await orAnswer(502, 'The AI provider could not draft a set right now. Please try again.', () =>
    generateProblemSet(wish)
  );
  if (problems.length === 0) throw new HttpError(502, "The AI didn't return a usable set. Try again, or add detail to your description.");
  res.json({ success: true, data: { problems } });
});

/** Lets the client show or hide the AI buttons. */
export const aiStatusController = handler('Failed to check the AI setup', async (_req, res) => {
  res.json({ success: true, data: { enabled: isAiConfigured() } });
});
