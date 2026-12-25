import { useQueryClient, UseQueryResult } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/apiError";
import * as collections from "@/services/CollectionService";
import { deleteLibrary, updateLibrary } from "@/services/LibraryService";
import { deleteProblem, updateProblem } from "@/services/ProblemService";
import { deleteSchemaLibrary, updateSchemaLibrary } from "@/services/SchemaLibraryService";
import { keys, useCollections, useLibraries, useProblems, useReload, useSchemaLibraries } from "./queries";

/** Runs a change and says how it went. Gives false if it failed. */
const report = async (change: () => Promise<unknown>, done: string, failed: string): Promise<boolean> => {
  try {
    await change();
    toast.success(done);
    return true;
  } catch (error) {
    toast.error(apiErrorMessage(error, failed));
    return false;
  }
};

interface ListOptions<T> {
  key: readonly unknown[];
  /** "Problem", as messages call one item. */
  noun: string;
  id: (item: T) => number;
  title: (item: T) => string;
  save: (item: T) => Promise<T>;
  erase: (id: number) => Promise<unknown>;
}

/** A list of the instructor's own things, with saving and deleting an item. Both
 *  tell the user how it went and give false if it failed. */
const useOwnList = <T extends object>(query: UseQueryResult<T[]>, { key, noun, id, title, save, erase }: ListOptions<T>) => {
  const client = useQueryClient();
  const reload = useReload();
  const change = (next: (items: T[]) => T[]) => {
    client.setQueryData<T[]>(key, (items) => items && next(items));
    void reload(key);
  };
  return {
    items: query.data ?? [],
    loading: query.isPending,
    error: query.data ? null : query.error,
    retry: query.refetch,
    update: (item: T) =>
      report(async () => {
        // The server's copy, because new test cases only get their ids there.
        const saved = await save(item);
        change((items) => items.map((old) => (id(old) === id(item) ? { ...old, ...saved } : old)));
      }, `${noun} "${title(item)}" updated successfully`, `Could not update the ${noun.toLowerCase()}`),
    remove: (itemId: number) =>
      report(async () => {
        await erase(itemId);
        change((items) => items.filter((old) => id(old) !== itemId));
      }, `${noun} deleted successfully`, `Failed to delete the ${noun.toLowerCase()}`),
  };
};

export const useOwnProblems = () =>
  useOwnList(useProblems(), {
    key: keys.problems, noun: "Problem", id: (p) => p.problemId, title: (p) => p.title,
    save: updateProblem, erase: deleteProblem,
  });

export const useOwnLibraries = () =>
  useOwnList(useLibraries(), {
    key: keys.libraries, noun: "Library", id: (l) => l.libraryId, title: (l) => l.name,
    save: updateLibrary, erase: deleteLibrary,
  });

export const useOwnSchemaLibraries = () =>
  useOwnList(useSchemaLibraries(), {
    key: keys.schemaLibraries, noun: "Schema library", id: (s) => s.schemaLibraryId, title: (s) => s.name,
    save: updateSchemaLibrary, erase: deleteSchemaLibrary,
  });

/** The instructor's collections. Every change gives false if it failed. */
export const useOwnCollections = () => {
  const reload = useReload();
  // A problem carries the ids of its collections, so the problems change too.
  const change = (run: () => Promise<unknown>, done: string, failed: string) =>
    report(async () => { await run(); await reload(keys.collections, keys.problems); }, done, failed);
  return {
    collections: useCollections().data ?? [],
    create: (name: string) =>
      change(() => collections.createCollection(name), `Collection "${name}" created`, "Failed to create collection"),
    rename: (id: number, name: string) =>
      change(() => collections.renameCollection(id, name), "Collection renamed", "Failed to rename collection"),
    remove: (id: number) =>
      change(() => collections.deleteCollection(id), "Collection deleted", "Failed to delete collection"),
    putIn: (id: number, name: string, problemIds: number[]) =>
      change(() => collections.addProblemsToCollection(id, problemIds), `Added ${count(problemIds)} to "${name}"`, "Failed to update collection"),
    takeOut: (id: number, name: string, problemIds: number[]) =>
      change(() => collections.removeProblemsFromCollection(id, problemIds), `Removed ${count(problemIds)} from "${name}"`, "Failed to update collection"),
  };
};

const count = (ids: number[]) => `${ids.length} problem${ids.length === 1 ? "" : "s"}`;
