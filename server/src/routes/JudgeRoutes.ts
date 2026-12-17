import { Router } from 'express';
import { getRunStatusHandler, getSubmitStatusHandler, runCodeHandler, submitHandler, previewGradeHandler } from '../controllers/JudgeController';
import { authMiddleware } from '../middleware/AuthMiddleware';

const router = Router();

// Every judge route needs a signed-in user: run executes arbitrary code in the
// sandbox, and the status routes return test results, so neither is public.
router.use(authMiddleware);

router.post('/run', runCodeHandler);
router.get('/status/run/:jobId', getRunStatusHandler);
router.get('/status/submit/:jobId', getSubmitStatusHandler);
router.post('/submit', submitHandler);
router.post('/preview-grade', previewGradeHandler);

export default router;
