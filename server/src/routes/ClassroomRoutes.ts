import { Router } from 'express';
import { createClassroomController, getClassroomByIdController, getClassroomsController, deleteClassroomController, joinClassroomController, toggleClassroomStatusController, importClassroomStudentsController, resetClassroomStudentPasswordController, removeClassroomStudentController} from '../controllers/ClassroomController';
import { asInstructor, asStudent, authMiddleware, requireRole } from '../middleware/AuthMiddleware';
import { rateLimit, REQUEST_LIMITS } from '../middleware/RateLimit';
import { requireClassroomOwner } from '../middleware/OwnershipMiddleware';

const router = Router();

router.post('/join', asStudent, rateLimit('join', REQUEST_LIMITS.joinClass), joinClassroomController);
router.post('/:classroomId/students/import', asInstructor, requireClassroomOwner, importClassroomStudentsController);
router.post('/:classroomId/students/reset-password', asInstructor, requireClassroomOwner, resetClassroomStudentPasswordController);
router.delete('/:classroomId/students/:studentId', asInstructor, requireClassroomOwner, removeClassroomStudentController);
router.post('/', asInstructor, createClassroomController);
router.get('/classrooms', authMiddleware, requireRole(['instructor', 'student']), getClassroomsController);
router.get('/:classroomId', authMiddleware, requireRole(['instructor', 'student']), getClassroomByIdController);
router.delete('/:classroomId', asInstructor, requireClassroomOwner, deleteClassroomController);
router.post('/:classroomId/toggle-status', authMiddleware, requireClassroomOwner, toggleClassroomStatusController);

export default router;
