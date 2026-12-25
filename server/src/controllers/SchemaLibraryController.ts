import {
  createSchemaLibrary,
  deleteSchemaLibrary,
  getSchemaLibrariesByInstructor,
  getSchemaLibraryById,
  updateSchemaLibrary,
} from '../models/SchemaLibraryModel';
import { schemaLibrary } from '../schemas/library';
import { notFound } from '../utils/errors';
import { handler } from '../utils/handler';
import { bodyOf } from '../utils/input';

export const createSchemaLibraryController = handler('Failed to create schema library', async (req, res) => {
  res.status(201).json({ success: true, data: await createSchemaLibrary(req.user!.role_id, bodyOf(req, schemaLibrary)) });
});

export const getSchemaLibrariesController = handler('Failed to fetch schema libraries', async (req, res) => {
  res.json({ success: true, data: await getSchemaLibrariesByInstructor(req.user!.role_id) });
});

export const getSchemaLibraryByIdController = handler('Failed to fetch schema library', async (req, res) => {
  const found = await getSchemaLibraryById(Number(req.params.schemaLibraryId));
  if (!found) throw notFound('Schema library not found');
  res.json({ success: true, data: found });
});

export const updateSchemaLibraryController = handler('Failed to update schema library', async (req, res) => {
  res.json({ success: true, data: await updateSchemaLibrary(Number(req.params.schemaLibraryId), bodyOf(req, schemaLibrary)) });
});

export const deleteSchemaLibraryController = handler('Failed to delete schema library', async (req, res) => {
  await deleteSchemaLibrary(Number(req.params.schemaLibraryId));
  res.json({ success: true, message: 'Schema library deleted successfully' });
});
