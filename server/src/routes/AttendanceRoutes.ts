import { Router } from "express";
import {
  findOrCreateSessionController,
  saveAttendanceController,
  listSessionsController,
  getAttendanceReportController,
} from "../controllers/AttendanceController";
import { asInstructor } from "../middleware/AuthMiddleware";
import { requireClassroomOwner, requireLabSessionOwner } from "../middleware/OwnershipMiddleware";

const router = Router();

router.use(asInstructor);

router.post("/sessions", findOrCreateSessionController);
router.put("/sessions/:sessionId", requireLabSessionOwner, saveAttendanceController);
router.get("/classrooms/:classroomId/sessions", requireClassroomOwner, listSessionsController);
router.get("/report/:assignmentId", getAttendanceReportController);

export default router;
