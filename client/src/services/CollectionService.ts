import apiClient from "./APIclient";

export interface ProblemCollection {
  collectionId: number;
  name: string;
  problemCount: number;
  createdAt: string;
}

export const getCollections = async (): Promise<ProblemCollection[]> => {
  try {
    const { data } = await apiClient.get("/collections");
    return (data?.data ?? []) as ProblemCollection[];
  } catch (error) {
    console.error("Error fetching collections:", error);
    return [];
  }
};

export const createCollection = async (name: string): Promise<ProblemCollection> => {
  const { data } = await apiClient.post("/collections", { name });
  return data.data as ProblemCollection;
};

export const renameCollection = async (collectionId: number, name: string): Promise<void> => {
  await apiClient.patch(`/collections/${collectionId}`, { name });
};

export const deleteCollection = async (collectionId: number): Promise<void> => {
  await apiClient.delete(`/collections/${collectionId}`);
};

export const addProblemsToCollection = async (
  collectionId: number,
  problemIds: number[]
): Promise<void> => {
  await apiClient.post(`/collections/${collectionId}/items`, { problemIds });
};

export const removeProblemsFromCollection = async (
  collectionId: number,
  problemIds: number[]
): Promise<void> => {
  await apiClient.delete(`/collections/${collectionId}/items`, { data: { problemIds } });
};
