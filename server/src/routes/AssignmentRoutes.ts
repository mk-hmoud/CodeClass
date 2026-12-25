import { Router } from 'express';
import { createAssignmentController, getAssignmentsController, getAssignmentByIdController, getAssignmentPreviewController, deleteAssignmentController, getRemainingAttemptsController, getUpcomingDeadlinesController, getMySubmissionController, getMyProgressController, releaseGradesController } from '../controllers/AssignmentController';
import { authMiddleware } from '../middleware/AuthMiddleware';
import { requireAssignmentOwner } from '../middleware/OwnershipMiddleware';

const router = Router();
//router.use(requireRole(["instructor"]));

router.post('/', authMiddleware, createAssignmentController);
router.get('/upcoming-deadlines', authMiddleware, getUpcomingDeadlinesController);
router.get('/assignments', authMiddleware, getAssignmentsController);
router.get('/:assignmentId', authMiddleware, getAssignmentByIdController);
router.get('/:assignmentId/preview', authMiddleware, getAssignmentPreviewController);
router.get('/:assignmentId/remaining-attempts', authMiddleware, getRemainingAttemptsController);
router.get('/:assignmentId/my-submission', authMiddleware, getMySubmissionController);
router.get('/:assignmentId/my-progress', authMiddleware, getMyProgressController);
router.post('/:assignmentId/release-grades', authMiddleware, releaseGradesController);
router.delete('/:assignmentId', authMiddleware, requireAssignmentOwner, deleteAssignmentController);
export default router;
