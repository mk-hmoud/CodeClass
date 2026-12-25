import { api } from './APIclient';
import { Library } from '../types/Library';

export const getLibraries = () => api.get<Library[]>('/libraries');
export const getLibraryById = (libraryId: number) => api.get<Library>(`/libraries/${libraryId}`);
export const createLibrary = (library: Omit<Library, 'libraryId'>) => api.post<{ libraryId: number }>('/libraries', library);
export const updateLibrary = (library: Library) => api.put<Library>(`/libraries/${library.libraryId}`, library);
export const deleteLibrary = (libraryId: number) => api.delete(`/libraries/${libraryId}`);
