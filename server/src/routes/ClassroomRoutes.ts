import { Router } from 'express';
import { createClassroomController, getClassroomByIdController, getClassroomsController, deleteClassroomController, joinClassroomController, toggleClassroomStatusController, importClassroomStudentsController, resetClassroomStudentPasswordController} from '../controllers/ClassroomController';
import { authMiddleware, requireRole } from '../middleware/AuthMiddleware';
import { rateLimit, REQUEST_LIMITS } from '../middleware/RateLimit';
import { requireClassroomOwner } from '../middleware/OwnershipMiddleware';
import { join } from 'path';

const router = Router();

router.post('/join', authMiddleware, rateLimit('join', REQUEST_LIMITS.joinClass), joinClassroomController);
router.post('/:classroomId/students/import', authMiddleware, requireRole(['instructor']), importClassroomStudentsController);
router.post('/:classroomId/students/reset-password', authMiddleware, requireRole(['instructor']), resetClassroomStudentPasswordController);
router.post('/', authMiddleware, createClassroomController);
router.get('/classrooms', authMiddleware, getClassroomsController);
router.get('/:classroomId', authMiddleware, getClassroomByIdController);
router.delete('/:classroomId', authMiddleware, deleteClassroomController);
router.post('/:classroomId/toggle-status', authMiddleware, requireClassroomOwner, toggleClassroomStatusController);

export default router;
