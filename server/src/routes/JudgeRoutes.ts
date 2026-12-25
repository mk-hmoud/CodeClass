import { Router } from 'express';
import { getRunStatusHandler, getSubmitStatusHandler, runCodeHandler, submitHandler, previewGradeHandler } from '../controllers/JudgeController';
import { authMiddleware, requireRole } from '../middleware/AuthMiddleware';
import { rateLimit, runBackpressure, REQUEST_LIMITS } from '../middleware/RateLimit';

const router = Router();

// Every judge route needs a signed-in user: run executes arbitrary code in the
// sandbox, and the status routes return test results, so neither is public.
router.use(authMiddleware);

router.post('/run', rateLimit('run', REQUEST_LIMITS.run), runBackpressure, runCodeHandler);
router.get('/status/run/:jobId', getRunStatusHandler);
router.get('/status/submit/:jobId', getSubmitStatusHandler);
router.post('/submit', requireRole(['student']), rateLimit('submit', REQUEST_LIMITS.submit), submitHandler);
router.post('/preview-grade', requireRole(['instructor']), rateLimit('preview-grade', REQUEST_LIMITS.previewGrade), previewGradeHandler);

export default router;
