import { api } from './APIclient';
import { SchemaLibrary } from '../types/SchemaLibrary';

export const getSchemaLibraries = () => api.get<SchemaLibrary[]>('/schema-libraries');
export const getSchemaLibraryById = (schemaLibraryId: number) => api.get<SchemaLibrary>(`/schema-libraries/${schemaLibraryId}`);
export const createSchemaLibrary = (library: Pick<SchemaLibrary, 'name' | 'description' | 'setupSql'>) =>
  api.post<SchemaLibrary>('/schema-libraries', library);
export const updateSchemaLibrary = (library: SchemaLibrary) =>
  api.put<SchemaLibrary>(`/schema-libraries/${library.schemaLibraryId}`, library);
export const deleteSchemaLibrary = (schemaLibraryId: number) => api.delete(`/schema-libraries/${schemaLibraryId}`);
