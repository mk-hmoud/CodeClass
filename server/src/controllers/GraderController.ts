import logger from '../config/logger';
import { Request, Response } from 'express';
import { InvalidGradeError, updateManualGrade } from '../services/grading/Grader';

/**
 * Records an instructor's grade. The submission is the one in the URL, which is
 * the one requireSubmissionOwner checked; an id in the body is ignored.
 */
export const updateManualGradeController = async (req: Request, res: Response): Promise<void> => {
  const fn = 'updateManualGradeController';
  const submissionId = Number(req.params.submissionId);
  const { manualScore, feedback } = (req.body ?? {}) as { manualScore?: unknown; feedback?: unknown };

  if (typeof manualScore !== 'number' || !Number.isFinite(manualScore)) {
    res.status(400).json({ success: false, message: 'manualScore must be a number' });
    return;
  }
  if (feedback !== undefined && feedback !== null && typeof feedback !== 'string') {
    res.status(400).json({ success: false, message: 'feedback must be text' });
    return;
  }

  try {
    const updated = await updateManualGrade({ submissionId, manualScore, feedback });
    logger.info({ fn, submissionId, userId: req.user?.id, finalScore: updated.finalScore }, `Submission ${submissionId} graded`);
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof InvalidGradeError) {
      res.status(400).json({ success: false, message: error.message });
      return;
    }
    logger.error({ fn, submissionId, error }, `Error updating manual grade: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to update manual grade' });
  }
};
