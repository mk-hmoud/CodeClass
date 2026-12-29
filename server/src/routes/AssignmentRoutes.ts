import { Router } from 'express';
import { createAssignmentController, getAssignmentByIdController, getAssignmentPreviewController, deleteAssignmentController, getRemainingAttemptsController, getUpcomingDeadlinesController, getLabLimitController, getMySubmissionController, getMyProgressController, releaseGradesController, updateAssignmentController } from '../controllers/AssignmentController';
import { asInstructor, asStudent, authMiddleware } from '../middleware/AuthMiddleware';
import { requireAssignmentOwner } from '../middleware/OwnershipMiddleware';

const router = Router();

router.post('/', asInstructor, createAssignmentController);
router.get('/upcoming-deadlines', asStudent, getUpcomingDeadlinesController);
router.get('/lab-limit', asInstructor, getLabLimitController);
router.get('/:assignmentId', authMiddleware, getAssignmentByIdController);
router.get('/:assignmentId/preview', asInstructor, requireAssignmentOwner, getAssignmentPreviewController);
router.get('/:assignmentId/remaining-attempts', asStudent, getRemainingAttemptsController);
router.get('/:assignmentId/my-submission', asStudent, getMySubmissionController);
router.get('/:assignmentId/my-progress', asStudent, getMyProgressController);
router.post('/:assignmentId/release-grades', asInstructor, requireAssignmentOwner, releaseGradesController);
router.put('/:assignmentId', asInstructor, requireAssignmentOwner, updateAssignmentController);
router.delete('/:assignmentId', authMiddleware, requireAssignmentOwner, deleteAssignmentController);
export default router;
