import { Request } from 'express';
import { createLibrary, deleteLibrary, getLibrariesByInstructor, getLibraryById, updateLibrary } from '../models/LibraryModel';
import { LibraryCreationData } from '../types';
import { notFound } from '../utils/errors';
import { handler } from '../utils/handler';

const libraryFrom = (req: Request): LibraryCreationData => ({
  instructorId: req.user!.role_id,
  name: req.body.name,
  description: req.body.description,
  files: req.body.files || [],
});

export const createLibraryController = handler('Failed to create library', async (req, res) => {
  res.status(201).json({ success: true, data: await createLibrary(libraryFrom(req)) });
});

export const getLibrariesController = handler('Failed to fetch libraries', async (req, res) => {
  res.json({ success: true, data: await getLibrariesByInstructor(req.user!.role_id) });
});

export const getLibraryByIdController = handler('Failed to fetch library', async (req, res) => {
  const library = await getLibraryById(Number(req.params.libraryId));
  if (!library) throw notFound('Library not found');
  res.json({ success: true, data: library });
});

export const updateLibraryController = handler('Failed to update library', async (req, res) => {
  res.json({ success: true, data: await updateLibrary(Number(req.params.libraryId), libraryFrom(req)) });
});

export const deleteLibraryController = handler('Failed to delete library', async (req, res) => {
  await deleteLibrary(Number(req.params.libraryId));
  res.json({ success: true, message: 'Library deleted successfully' });
});
