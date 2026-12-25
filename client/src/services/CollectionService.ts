import { api } from './APIclient';

export interface ProblemCollection {
  collectionId: number;
  name: string;
  problemCount: number;
  createdAt: string;
}

export const getCollections = () => api.get<ProblemCollection[]>('/collections');
export const createCollection = (name: string) => api.post<ProblemCollection>('/collections', { name });
export const renameCollection = (collectionId: number, name: string) => api.patch(`/collections/${collectionId}`, { name });
export const deleteCollection = (collectionId: number) => api.delete(`/collections/${collectionId}`);
export const addProblemsToCollection = (collectionId: number, problemIds: number[]) =>
  api.post(`/collections/${collectionId}/items`, { problemIds });
export const removeProblemsFromCollection = (collectionId: number, problemIds: number[]) =>
  api.delete(`/collections/${collectionId}/items`, { problemIds });
