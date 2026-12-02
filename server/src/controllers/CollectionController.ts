import { Request, Response } from "express";
import logger from "../config/logger";
import {
  getCollectionsByInstructor,
  createCollection,
  renameCollection,
  deleteCollection,
  addProblemsToCollection,
  removeProblemsFromCollection,
  DuplicateCollectionError,
} from "../models/CollectionModel";

/** For an instructor, role_id is the instructor_id (same as ProblemController). */
const instructorId = (req: Request): number | null =>
  req.user && req.user.role_id ? (req.user.role_id as number) : null;

const asProblemIds = (v: unknown): number[] =>
  Array.isArray(v) ? v.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0) : [];

export const getCollectionsController = async (req: Request, res: Response): Promise<void> => {
  const id = instructorId(req);
  if (!id) { res.status(401).json({ success: false, message: "Unauthorized" }); return; }
  try {
    res.status(200).json({ success: true, data: await getCollectionsByInstructor(id) });
  } catch (err) {
    logger.error({ fn: "getCollections", err }, "Error fetching collections");
    res.status(500).json({ success: false, message: "Failed to fetch collections" });
  }
};

export const createCollectionController = async (req: Request, res: Response): Promise<void> => {
  const id = instructorId(req);
  if (!id) { res.status(401).json({ success: false, message: "Unauthorized" }); return; }
  const name = String(req.body?.name ?? "").trim();
  if (!name) { res.status(400).json({ success: false, message: "A collection name is required." }); return; }
  try {
    res.status(201).json({ success: true, data: await createCollection(id, name) });
  } catch (err) {
    if (err instanceof DuplicateCollectionError) {
      res.status(409).json({ success: false, message: err.message });
      return;
    }
    logger.error({ fn: "createCollection", err }, "Error creating collection");
    res.status(500).json({ success: false, message: "Failed to create collection" });
  }
};

export const renameCollectionController = async (req: Request, res: Response): Promise<void> => {
  const id = instructorId(req);
  if (!id) { res.status(401).json({ success: false, message: "Unauthorized" }); return; }
  const collectionId = Number(req.params.collectionId);
  const name = String(req.body?.name ?? "").trim();
  if (!Number.isInteger(collectionId) || collectionId <= 0) { res.status(400).json({ success: false, message: "Invalid collection id" }); return; }
  if (!name) { res.status(400).json({ success: false, message: "A collection name is required." }); return; }
  try {
    const ok = await renameCollection(id, collectionId, name);
    if (!ok) { res.status(404).json({ success: false, message: "Collection not found" }); return; }
    res.status(200).json({ success: true });
  } catch (err) {
    if (err instanceof DuplicateCollectionError) {
      res.status(409).json({ success: false, message: err.message });
      return;
    }
    logger.error({ fn: "renameCollection", err }, "Error renaming collection");
    res.status(500).json({ success: false, message: "Failed to rename collection" });
  }
};

export const deleteCollectionController = async (req: Request, res: Response): Promise<void> => {
  const id = instructorId(req);
  if (!id) { res.status(401).json({ success: false, message: "Unauthorized" }); return; }
  const collectionId = Number(req.params.collectionId);
  if (!Number.isInteger(collectionId) || collectionId <= 0) { res.status(400).json({ success: false, message: "Invalid collection id" }); return; }
  try {
    const ok = await deleteCollection(id, collectionId);
    if (!ok) { res.status(404).json({ success: false, message: "Collection not found" }); return; }
    res.status(200).json({ success: true });
  } catch (err) {
    logger.error({ fn: "deleteCollection", err }, "Error deleting collection");
    res.status(500).json({ success: false, message: "Failed to delete collection" });
  }
};

export const addItemsController = async (req: Request, res: Response): Promise<void> => {
  const id = instructorId(req);
  if (!id) { res.status(401).json({ success: false, message: "Unauthorized" }); return; }
  const collectionId = Number(req.params.collectionId);
  const problemIds = asProblemIds(req.body?.problemIds);
  if (!Number.isInteger(collectionId) || collectionId <= 0) { res.status(400).json({ success: false, message: "Invalid collection id" }); return; }
  try {
    const ok = await addProblemsToCollection(id, collectionId, problemIds);
    if (!ok) { res.status(404).json({ success: false, message: "Collection not found" }); return; }
    res.status(200).json({ success: true });
  } catch (err) {
    logger.error({ fn: "addItems", err }, "Error adding problems to collection");
    res.status(500).json({ success: false, message: "Failed to add problems" });
  }
};

export const removeItemsController = async (req: Request, res: Response): Promise<void> => {
  const id = instructorId(req);
  if (!id) { res.status(401).json({ success: false, message: "Unauthorized" }); return; }
  const collectionId = Number(req.params.collectionId);
  const problemIds = asProblemIds(req.body?.problemIds);
  if (!Number.isInteger(collectionId) || collectionId <= 0) { res.status(400).json({ success: false, message: "Invalid collection id" }); return; }
  try {
    const ok = await removeProblemsFromCollection(id, collectionId, problemIds);
    if (!ok) { res.status(404).json({ success: false, message: "Collection not found" }); return; }
    res.status(200).json({ success: true });
  } catch (err) {
    logger.error({ fn: "removeItems", err }, "Error removing problems from collection");
    res.status(500).json({ success: false, message: "Failed to remove problems" });
  }
};
