import { Router } from 'express';
import { login, validateToken, changeOwnPassword } from '../controllers/AuthController';
import { authMiddleware } from '../middleware/AuthMiddleware';
import { loginThrottle } from '../middleware/RateLimit';

const router = Router();

router.post('/login', loginThrottle, login);
router.get('/validate-token', validateToken);
router.post('/change-password', authMiddleware, changeOwnPassword);

export default router;
