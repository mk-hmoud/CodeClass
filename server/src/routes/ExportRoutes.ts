import { Router } from 'express';
import { exportController } from '../controllers/ExportController';
import { authMiddleware } from '../middleware/AuthMiddleware';
import { requireAssignmentOwner } from '../middleware/OwnershipMiddleware';
import { EXPORT_FORMATS } from '../services/export/formats';

const router = Router();

for (const format of Object.keys(EXPORT_FORMATS)) {
  router.post(`/:assignmentId/${format}`, authMiddleware, requireAssignmentOwner, exportController(format));
}

export default router;
