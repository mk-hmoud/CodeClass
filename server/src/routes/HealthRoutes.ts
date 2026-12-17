import { Router } from 'express';
import { checkHealth } from '../services/health/health';

const router = Router();

// Public on purpose so an uptime monitor can poll it; it reveals only counts.
router.get('/', async (_req, res) => {
  const report = await checkHealth();
  res.status(report.status === 'ok' ? 200 : 503).json(report);
});

export default router;
