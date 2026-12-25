import logger from '../config/logger';
import { manualGrade } from '../schemas/assignment';
import { updateManualGrade } from '../services/grading/Grader';
import { handler } from '../utils/handler';
import { bodyOf } from '../utils/input';

/**
 * Records an instructor's grade. The submission is the one in the URL, which is
 * the one requireSubmissionOwner checked; an id in the body is ignored.
 */
export const updateManualGradeController = handler('Failed to update manual grade', async (req, res) => {
  const submissionId = Number(req.params.submissionId);
  const { manualScore, feedback } = bodyOf(req, manualGrade);

  const updated = await updateManualGrade({ submissionId, manualScore, feedback });
  logger.info({ fn: 'updateManualGrade', submissionId, userId: req.user!.id, finalScore: updated.finalScore }, `Submission ${submissionId} graded`);
  res.json({ success: true, data: updated });
});
