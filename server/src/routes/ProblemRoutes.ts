import { Router } from "express";
import {
  createProblemController,
  getProblemsController,
  getProblemByIdController,
  updateProblemController,
  deleteProblemController,
  suggestTestCasesController,
  generateProblemController,
  generateProblemSetController,
  aiStatusController,
} from "../controllers/ProblemController";
import { authMiddleware, requireRole } from "../middleware/AuthMiddleware";
import { rateLimit, REQUEST_LIMITS } from "../middleware/RateLimit";
import { requireProblemOwner } from "../middleware/OwnershipMiddleware";

const router = Router();
const aiLimit = rateLimit("ai", REQUEST_LIMITS.aiDraft);

router.use(authMiddleware, requireRole(["instructor"]));

router.get("/ai/status", aiStatusController);
router.post("/ai/suggest-test-cases", aiLimit, suggestTestCasesController);
router.post("/ai/generate-problem", aiLimit, generateProblemController);
router.post("/ai/generate-problem-set", aiLimit, generateProblemSetController);
router.post("/", createProblemController);
router.get("/", getProblemsController);
router.get("/:problemId", requireProblemOwner, getProblemByIdController);
router.put("/:problemId", requireProblemOwner, updateProblemController);
router.delete("/:problemId", requireProblemOwner, deleteProblemController);

export default router;
