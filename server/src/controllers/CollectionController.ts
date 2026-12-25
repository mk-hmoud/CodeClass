import { Request } from 'express';
import {
  addProblemsToCollection,
  createCollection,
  deleteCollection,
  getCollectionsByInstructor,
  removeProblemsFromCollection,
  renameCollection,
} from '../models/CollectionModel';
import { collection, collectionProblems } from '../schemas/library';
import { notFound } from '../utils/errors';
import { handler } from '../utils/handler';
import { bodyOf, parseId } from '../utils/input';

const problemIdsFrom = (req: Request): number[] => bodyOf(req, collectionProblems).problemIds;

const nameFrom = (req: Request): string => bodyOf(req, collection).name;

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
