import { Router } from "express";
import {
  createSchemaLibraryController,
  getSchemaLibrariesController,
  getSchemaLibraryByIdController,
  updateSchemaLibraryController,
  deleteSchemaLibraryController,
} from "../controllers/SchemaLibraryController";
import { asInstructor } from "../middleware/AuthMiddleware";
import { requireSchemaLibraryOwner } from "../middleware/OwnershipMiddleware";

const router = Router();

router.use(asInstructor);

router.post("/", createSchemaLibraryController);
router.get("/", getSchemaLibrariesController);
router.get("/:schemaLibraryId", requireSchemaLibraryOwner, getSchemaLibraryByIdController);
router.put("/:schemaLibraryId", requireSchemaLibraryOwner, updateSchemaLibraryController);
router.delete("/:schemaLibraryId", requireSchemaLibraryOwner, deleteSchemaLibraryController);

export default router;
