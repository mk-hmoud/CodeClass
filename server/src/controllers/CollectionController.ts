import { Request } from 'express';
import { parseId } from '../middleware/OwnershipMiddleware';
import {
  addProblemsToCollection,
  createCollection,
  deleteCollection,
  getCollectionsByInstructor,
  removeProblemsFromCollection,
  renameCollection,
} from '../models/CollectionModel';
import { badRequest, notFound } from '../utils/errors';
import { handler } from '../utils/handler';

const problemIdsFrom = (req: Request): number[] => {
  const ids: unknown = req.body.problemIds;
  return Array.isArray(ids) ? ids.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
};

const nameFrom = (req: Request): string => {
  const name = String(req.body.name ?? '').trim();
  if (!name) throw badRequest('A collection name is required.');
  return name;
};

const collectionId = (req: Request): number => parseId(req.params.collectionId, 'collection');

/** The model changes only the instructor's own collections and says whether it found one. */
const assertFound = (found: boolean): void => {
  if (!found) throw notFound('Collection not found');
};

export const getCollectionsController = handler('Failed to fetch collections', async (req, res) => {
  res.json({ success: true, data: await getCollectionsByInstructor(req.user!.role_id) });
});

export const createCollectionController = handler('Failed to create collection', async (req, res) => {
  res.status(201).json({ success: true, data: await createCollection(req.user!.role_id, nameFrom(req)) });
});

export const renameCollectionController = handler('Failed to rename collection', async (req, res) => {
  assertFound(await renameCollection(req.user!.role_id, collectionId(req), nameFrom(req)));
  res.json({ success: true });
});

export const deleteCollectionController = handler('Failed to delete collection', async (req, res) => {
  assertFound(await deleteCollection(req.user!.role_id, collectionId(req)));
  res.json({ success: true });
});

export const addItemsController = handler('Failed to add problems', async (req, res) => {
  assertFound(await addProblemsToCollection(req.user!.role_id, collectionId(req), problemIdsFrom(req)));
  res.json({ success: true });
});

export const removeItemsController = handler('Failed to remove problems', async (req, res) => {
  assertFound(await removeProblemsFromCollection(req.user!.role_id, collectionId(req), problemIdsFrom(req)));
  res.json({ success: true });
});
