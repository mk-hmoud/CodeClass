import express, { Router } from "express";
import { uploadAssetController, getAssetController } from "../controllers/AssetController";
import { authMiddleware, requireRole } from "../middleware/AuthMiddleware";

const router = Router();

// Public capability URL — <img> tags can't carry the localStorage JWT.
router.get("/:assetId", getAssetController);

// Instructor-only upload. Its own body parser with a raised limit (base64 images
// exceed the global 100kb express.json cap); this router is mounted before the
// global parser in server.ts so that cap never rejects an upload first.
router.post(
  "/",
  authMiddleware,
  requireRole(["instructor"]),
  express.json({ limit: "8mb" }),
  uploadAssetController
);

export default router;
