import { Router } from 'express';
import { getRunStatusHandler, getSubmitStatusHandler, runCodeHandler, submitHandler, previewGradeHandler } from '../controllers/JudgeController';
import { authMiddleware } from '../middleware/AuthMiddleware';
import { rateLimit, runBackpressure, JUDGE_LIMITS } from '../middleware/RateLimit';

const router = Router();

// Every judge route needs a signed-in user: run executes arbitrary code in the
// sandbox, and the status routes return test results, so neither is public.
router.use(authMiddleware);

router.post('/run', rateLimit('run', JUDGE_LIMITS.run), runBackpressure, runCodeHandler);
router.get('/status/run/:jobId', getRunStatusHandler);
router.get('/status/submit/:jobId', getSubmitStatusHandler);
router.post('/submit', rateLimit('submit', JUDGE_LIMITS.submit), submitHandler);
router.post('/preview-grade', rateLimit('preview-grade', JUDGE_LIMITS.previewGrade), previewGradeHandler);

export default router;
