import { Router } from 'express';
import { createUser, getAllUsers, deleteUser, getAllClassrooms, deleteClassroom, getAnalytics, changeUserPassword, bulkCreateUsers, bulkEnrollStudents, getMaintenanceStatus, setMaintenanceStatus, resetStudentPasswordsController, getLabAccess, setLabAccess } from '../controllers/AdminController';
import { authMiddleware, requireRole } from '../middleware/AuthMiddleware';

const router = Router();

router.use(authMiddleware);
router.use(requireRole(['admin']));

router.post('/users', createUser);
router.post('/users/bulk', bulkCreateUsers);
router.post('/users/reset-passwords', resetStudentPasswordsController);
router.get('/users', getAllUsers);
router.delete('/users/:id', deleteUser);
router.put('/users/:id/password', changeUserPassword);

// Classroom management
router.get('/classrooms', getAllClassrooms);
router.delete('/classrooms/:id', deleteClassroom);
router.post('/classrooms/:id/enroll-bulk', bulkEnrollStudents);
router.get('/analytics', getAnalytics);

router.get('/maintenance', getMaintenanceStatus);
router.put('/maintenance', setMaintenanceStatus);

router.get('/lab-access', getLabAccess);
router.put('/lab-access', setLabAccess);

export default router;
