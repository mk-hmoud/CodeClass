import { Router } from "express";
import {
  createGroupController,
  getGroupsController,
  updateGroupController,
  deleteGroupController,
  setGroupRosterController,
  importGroupRostersController,
} from "../controllers/GroupController";
import { asInstructor } from "../middleware/AuthMiddleware";
import { requireGroupOwner } from "../middleware/OwnershipMiddleware";

const router = Router();

router.use(asInstructor);

router.post("/", createGroupController);
router.post("/import-rosters", importGroupRostersController);
router.get("/", getGroupsController);
router.put("/:groupId", requireGroupOwner, updateGroupController);
router.delete("/:groupId", requireGroupOwner, deleteGroupController);
router.put("/:groupId/roster", requireGroupOwner, setGroupRosterController);

export default router;
