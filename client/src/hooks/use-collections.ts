import { useCallback, useEffect, useState } from "react";
import { apiErrorMessage } from "@/lib/apiError";
import { toast } from "sonner";
import {
  ProblemCollection,
  getCollections,
  createCollection as apiCreate,
  renameCollection as apiRename,
  deleteCollection as apiDelete,
} from "@/services/CollectionService";

export function useCollections() {
  const [collections, setCollections] = useState<ProblemCollection[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setCollections(await getCollections());
    } catch {
      toast.error("Failed to load collections");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const create = async (name: string) => {
    try {
      const c = await apiCreate(name);
      setCollections((prev) => [...prev, c].sort((a, b) => a.name.localeCompare(b.name)));
      toast.success(`Collection "${name}" created`);
      return c;
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to create collection"));
      throw err;
    }
  };

  const rename = async (collectionId: number, name: string) => {
    try {
      await apiRename(collectionId, name);
      setCollections((prev) =>
        prev.map((c) => (c.collectionId === collectionId ? { ...c, name } : c))
            .sort((a, b) => a.name.localeCompare(b.name))
      );
      toast.success("Collection renamed");
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to rename collection"));
      throw err;
    }
  };

  const remove = async (collectionId: number) => {
    try {
      await apiDelete(collectionId);
      setCollections((prev) => prev.filter((c) => c.collectionId !== collectionId));
      toast.success("Collection deleted");
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to delete collection"));
      throw err;
    }
  };

  return { collections, loading, refresh, create, rename, remove, setCollections };
}
