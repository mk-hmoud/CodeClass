import { Router } from 'express';
import { authMiddleware } from '../middleware/AuthMiddleware';
import { requireSubmissionOwner } from '../middleware/OwnershipMiddleware';
import { updateManualGradeController } from '../controllers/GraderController';

const router = Router();

router.post('/:submissionId/grade', authMiddleware, requireSubmissionOwner, updateManualGradeController);

export default router;
