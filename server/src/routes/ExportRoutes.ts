import { Router } from 'express';
import { authMiddleware } from '../middleware/AuthMiddleware';
import { requireAssignmentOwner } from '../middleware/OwnershipMiddleware';
import { 
  exportCSVHandler, 
  exportExcelHandler, 
  exportJSONHandler, 
  exportPDFHandler, 
  exportXMLHandler, 
  exportZIPHandler 
} from '../services/export/Exporter';

const router = Router();

router.post('/:assignmentId/csv', authMiddleware, requireAssignmentOwner, exportCSVHandler);
router.post('/:assignmentId/json', authMiddleware, requireAssignmentOwner, exportJSONHandler);
router.post('/:assignmentId/xml', authMiddleware, requireAssignmentOwner, exportXMLHandler);
router.post('/:assignmentId/zip', authMiddleware, requireAssignmentOwner, exportZIPHandler);
router.post('/:assignmentId/excel', authMiddleware, requireAssignmentOwner, exportExcelHandler);
router.post('/:assignmentId/pdf', authMiddleware, requireAssignmentOwner, exportPDFHandler);

export default router;