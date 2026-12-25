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
import { requireProblemOwner } from "../middleware/OwnershipMiddleware";

const router = Router();

router.use(authMiddleware, requireRole(["instructor"]));

router.get("/ai/status", aiStatusController);
router.post("/ai/suggest-test-cases", suggestTestCasesController);
router.post("/ai/generate-problem", generateProblemController);
router.post("/ai/generate-problem-set", generateProblemSetController);
router.post("/", createProblemController);
router.get("/", getProblemsController);
router.get("/:problemId", requireProblemOwner, getProblemByIdController);
router.put("/:problemId", requireProblemOwner, updateProblemController);
router.delete("/:problemId", requireProblemOwner, deleteProblemController);

export default router;
