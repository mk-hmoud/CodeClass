import { Router } from "express";
import {
  createLibraryController,
  getLibrariesController,
  getLibraryByIdController,
  updateLibraryController,
  deleteLibraryController,
} from "../controllers/LibraryController";
import { asInstructor } from "../middleware/AuthMiddleware";
import { requireLibraryOwner } from "../middleware/OwnershipMiddleware";

const router = Router();

router.use(asInstructor);

router.post("/", createLibraryController);
router.get("/", getLibrariesController);
router.get("/:libraryId", requireLibraryOwner, getLibraryByIdController);
router.put("/:libraryId", requireLibraryOwner, updateLibraryController);
router.delete("/:libraryId", requireLibraryOwner, deleteLibraryController);

export default router;
