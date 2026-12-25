import { Router } from "express";
import {
  getCollectionsController,
  createCollectionController,
  renameCollectionController,
  deleteCollectionController,
  addItemsController,
  removeItemsController,
} from "../controllers/CollectionController";
import { asInstructor } from "../middleware/AuthMiddleware";

const router = Router();

router.use(asInstructor);

router.get("/", getCollectionsController);
router.post("/", createCollectionController);
router.patch("/:collectionId", renameCollectionController);
router.delete("/:collectionId", deleteCollectionController);
router.post("/:collectionId/items", addItemsController);
router.delete("/:collectionId/items", removeItemsController);

export default router;
