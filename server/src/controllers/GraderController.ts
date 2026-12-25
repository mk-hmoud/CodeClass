import logger from '../config/logger';
import { updateManualGrade } from '../services/grading/Grader';
import { badRequest } from '../utils/errors';
import { handler } from '../utils/handler';

/**
 * Records an instructor's grade. The submission is the one in the URL, which is
 * the one requireSubmissionOwner checked; an id in the body is ignored.
 */
export const updateManualGradeController = handler('Failed to update manual grade', async (req, res) => {
  const submissionId = Number(req.params.submissionId);
  const { manualScore, feedback } = req.body as { manualScore?: unknown; feedback?: unknown };
  if (typeof manualScore !== 'number' || !Number.isFinite(manualScore)) throw badRequest('manualScore must be a number');
  if (feedback !== undefined && feedback !== null && typeof feedback !== 'string') throw badRequest('feedback must be text');

  const updated = await updateManualGrade({ submissionId, manualScore, feedback });
  logger.info({ fn: 'updateManualGrade', submissionId, userId: req.user!.id, finalScore: updated.finalScore }, `Submission ${submissionId} graded`);
  res.json({ success: true, data: updated });
});
