import { Request } from 'express';
import {
  createSchemaLibrary,
  deleteSchemaLibrary,
  getSchemaLibrariesByInstructor,
  getSchemaLibraryById,
  updateSchemaLibrary,
} from '../models/SchemaLibraryModel';
import { SchemaLibraryCreationData } from '../types';
import { badRequest, notFound } from '../utils/errors';
import { handler } from '../utils/handler';

const schemaLibraryFrom = (req: Request): SchemaLibraryCreationData => {
  const { name, description, setupSql } = req.body;
  if (!name || !setupSql) throw badRequest('name and setupSql are required');
  return { instructorId: req.user!.role_id, name, description, setupSql };
};

export const createSchemaLibraryController = handler('Failed to create schema library', async (req, res) => {
  res.status(201).json({ success: true, data: await createSchemaLibrary(schemaLibraryFrom(req)) });
});

export const getSchemaLibrariesController = handler('Failed to fetch schema libraries', async (req, res) => {
  res.json({ success: true, data: await getSchemaLibrariesByInstructor(req.user!.role_id) });
});

export const getSchemaLibraryByIdController = handler('Failed to fetch schema library', async (req, res) => {
  const schemaLibrary = await getSchemaLibraryById(Number(req.params.schemaLibraryId));
  if (!schemaLibrary) throw notFound('Schema library not found');
  res.json({ success: true, data: schemaLibrary });
});

export const updateSchemaLibraryController = handler('Failed to update schema library', async (req, res) => {
  res.json({ success: true, data: await updateSchemaLibrary(Number(req.params.schemaLibraryId), schemaLibraryFrom(req)) });
});

export const deleteSchemaLibraryController = handler('Failed to delete schema library', async (req, res) => {
  await deleteSchemaLibrary(Number(req.params.schemaLibraryId));
  res.json({ success: true, message: 'Schema library deleted successfully' });
});
