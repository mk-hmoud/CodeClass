import { createLibrary, deleteLibrary, getLibrariesByInstructor, getLibraryById, updateLibrary } from '../models/LibraryModel';
import { library } from '../schemas/library';
import { notFound } from '../utils/errors';
import { handler } from '../utils/handler';
import { bodyOf } from '../utils/input';

export const createLibraryController = handler('Failed to create library', async (req, res) => {
  res.status(201).json({ success: true, data: await createLibrary(req.user!.role_id, bodyOf(req, library)) });
});

export const getLibrariesController = handler('Failed to fetch libraries', async (req, res) => {
  res.json({ success: true, data: await getLibrariesByInstructor(req.user!.role_id) });
});

export const getLibraryByIdController = handler('Failed to fetch library', async (req, res) => {
  const found = await getLibraryById(Number(req.params.libraryId));
  if (!found) throw notFound('Library not found');
  res.json({ success: true, data: found });
});

export const updateLibraryController = handler('Failed to update library', async (req, res) => {
  res.json({ success: true, data: await updateLibrary(Number(req.params.libraryId), bodyOf(req, library)) });
});

export const deleteLibraryController = handler('Failed to delete library', async (req, res) => {
  await deleteLibrary(Number(req.params.libraryId));
  res.json({ success: true, message: 'Library deleted successfully' });
});
