import React, { useMemo, useState } from "react";
import { apiErrorMessage } from "@/lib/apiError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ProblemList from "./ProblemList";
import { Book, ChevronDown, ChevronUp, Plus, Search, Wand2, Upload, FolderOpen, Settings2, CheckSquare, X } from "lucide-react";
import ProblemDetailDialog from "./ProblemDetailDialog";
import ManageCollectionsDialog from "./ManageCollectionsDialog";
import { Problem } from "../../../../types/Problem";
import { useProblems } from "@/hooks/use-problems";
import { useCollections } from "@/hooks/use-collections";
import { addProblemsToCollection, removeProblemsFromCollection } from "@/services/CollectionService";
import { useNavigate } from "react-router-dom";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import LoadError from "@/components/LoadError";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";

interface ProblemsSectionProps {
  activeTab: string;
}

const Chip = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${active ? "bg-primary/10 border-primary text-primary" : "border-border text-muted-foreground hover:bg-muted"}`}
  >
    {children}
  </button>
);

const ProblemsSection = ({ activeTab }: ProblemsSectionProps) => {
  const navigate = useNavigate();
  const { problems, setProblems, loading, error, reload, update, remove } =
    useProblems();
  const [showProblems, setShowProblems] = useState(true);
  const [currentProblem, setCurrentProblem] = useState<Problem | null>(null);
  const [deleteProblemDialogOpen, setDeleteProblemDialogOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [runtime, setRuntime] = useState<string | null>(null);

  // Collections
  const { collections, refresh: refreshCollections, create, rename, remove: removeCollection } = useCollections();
  const [collectionFilter, setCollectionFilter] = useState<number | "all" | "uncat">("all");
  const [manageOpen, setManageOpen] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const collectionsById = useMemo(
    () => new Map(collections.map((c) => [c.collectionId, c.name])),
    [collections]
  );

  const hasSystems = useMemo(() => problems.some((p) => p.runtime === "systems"), [problems]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return problems.filter((p) => {
      if (runtime && (p.runtime ?? "standard") !== runtime) return false;
      if (collectionFilter === "uncat" && (p.collectionIds?.length ?? 0) > 0) return false;
      if (typeof collectionFilter === "number" && !(p.collectionIds ?? []).includes(collectionFilter)) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q) ||
        (p.tags ?? "").toLowerCase().includes(q)
      );
    });
  }, [problems, query, runtime, collectionFilter]);

  const toggleSelect = (id: number) =>
    setSelectedIds((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const exitSelectMode = () => { setSelectMode(false); setSelectedIds(new Set()); };

  // Add/remove the current selection to/from a collection, patching the in-memory
  // problems so badges + the collection filter update without a refetch.
  const applyMembership = async (collectionId: number, add: boolean) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      if (add) await addProblemsToCollection(collectionId, ids);
      else await removeProblemsFromCollection(collectionId, ids);
      const idSet = new Set(ids);
      setProblems((prev) =>
        prev.map((p) => {
          if (!idSet.has(p.problemId)) return p;
          const cur = new Set(p.collectionIds ?? []);
          if (add) cur.add(collectionId);
          else cur.delete(collectionId);
          return { ...p, collectionIds: [...cur] };
        })
      );
      refreshCollections();
      const name = collectionsById.get(collectionId) ?? "collection";
      toast.success(`${add ? "Added" : "Removed"} ${ids.length} problem${ids.length === 1 ? "" : "s"} ${add ? "to" : "from"} "${name}"`);
      exitSelectMode();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to update collection"));
    }
  };

  const toggleProblemsSection = () => {
    setShowProblems(!showProblems);
  };

  const openNewProblemDialog = () => {
    navigate("/instructor/problems/create");
  };

  const handleViewProblem = (problem: Problem) => {
    setCurrentProblem(problem);
    setIsEditing(false);
    setDialogOpen(true);
  };

  const handleEditProblem = (problem: Problem) => {
    setCurrentProblem(problem);
    setIsEditing(true);
    setDialogOpen(true);
  };

  const confirmDeleteProblem = (problem: Problem, e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentProblem(problem);
    setDeleteProblemDialogOpen(true);
  };

  const handleSaveProblem = async (editedProblem: Problem) => {
    try {
      await update(editedProblem);
      setDialogOpen(false);
    } catch (error) {
      console.error("Error updating problem:", error);
    }
  };

  const handleDeleteProblem = async () => {
    try {
      if (currentProblem?.problemId) {
        await remove(currentProblem.problemId as number);
      }
      setDeleteProblemDialogOpen(false);
    } catch (error) {
      console.error("Error deleting problem:", error);
    }
  };

  return (
    <div className="bg-background text-foreground rounded-lg border border-border p-6">
      <div className="flex justify-between items-center mb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Book size={20} />
            Problems
          </h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleProblemsSection}
            aria-label={showProblems ? "Hide problems" : "Show problems"}
          >
            {showProblems ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="gap-2" onClick={() => setManageOpen(true)}>
            <FolderOpen size={16} />
            Collections
          </Button>
          <Button variant="outline" className="gap-2" onClick={() => navigate("/instructor/problems/draft-set?mode=import")}>
            <Upload size={16} />
            Import
          </Button>
          <Button variant="outline" className="gap-2" onClick={() => navigate("/instructor/problems/draft-set")}>
            <Wand2 size={16} />
            Draft a set
          </Button>
          <Button className="gap-2" onClick={() => openNewProblemDialog()}>
            <Plus size={16} />
            Create Problem
          </Button>
        </div>
      </div>

      {loading && <div className="text-center py-8">Loading...</div>}
      {error && !loading && <LoadError what="your problems" onRetry={reload} />}

      {showProblems && problems.length > 0 && (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
            <div className="relative flex-1 min-w-0">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search problems…"
                className="pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {hasSystems && (
                <Chip active={runtime === "systems"} onClick={() => setRuntime(runtime === "systems" ? null : "systems")}>systems</Chip>
              )}
              <Button
                variant={selectMode ? "default" : "outline"}
                size="sm"
                className="h-7 gap-1.5"
                onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
              >
                <CheckSquare size={14} />
                {selectMode ? "Done" : "Select"}
              </Button>
            </div>
          </div>

          {/* Collection filter row */}
          {collections.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              <span className="text-xs text-muted-foreground mr-0.5 flex items-center gap-1"><FolderOpen size={12} /> Collections:</span>
              <Chip active={collectionFilter === "all"} onClick={() => setCollectionFilter("all")}>All</Chip>
              {collections.map((c) => (
                <Chip key={c.collectionId} active={collectionFilter === c.collectionId} onClick={() => setCollectionFilter(c.collectionId)}>
                  {c.name} <span className="opacity-60">{c.problemCount}</span>
                </Chip>
              ))}
              <Chip active={collectionFilter === "uncat"} onClick={() => setCollectionFilter("uncat")}>Uncategorized</Chip>
              <button
                type="button"
                onClick={() => setManageOpen(true)}
                className="px-2 py-1 rounded-full text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
              >
                <Settings2 size={12} /> Manage
              </button>
            </div>
          )}

          {/* Bulk selection toolbar */}
          {selectMode && (
            <div className="flex flex-wrap items-center gap-2 mb-3 p-2.5 rounded-lg border border-primary/30 bg-primary/5">
              <span className="text-sm font-medium">{selectedIds.size} selected</span>
              <div className="flex-1" />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" className="gap-1.5" disabled={selectedIds.size === 0 || collections.length === 0}>
                    <FolderOpen size={14} /> Add to collection
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {collections.length === 0 ? (
                    <DropdownMenuItem disabled>No collections yet</DropdownMenuItem>
                  ) : (
                    collections.map((c) => (
                      <DropdownMenuItem key={c.collectionId} onClick={() => applyMembership(c.collectionId, true)}>
                        {c.name}
                      </DropdownMenuItem>
                    ))
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              {typeof collectionFilter === "number" && (
                <Button
                  size="sm" variant="outline" className="gap-1.5"
                  disabled={selectedIds.size === 0}
                  onClick={() => applyMembership(collectionFilter, false)}
                >
                  Remove from "{collectionsById.get(collectionFilter)}"
                </Button>
              )}
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={exitSelectMode}>
                <X size={14} /> Cancel
              </Button>
            </div>
          )}

          <p className="text-xs text-muted-foreground mb-3">
            {filtered.length} of {problems.length} problem{problems.length === 1 ? "" : "s"}
          </p>

          {filtered.length > 0 ? (
            <ProblemList
              problems={filtered}
              onView={handleViewProblem}
              onEdit={(problem, e) => {
                e.stopPropagation();
                handleEditProblem(problem);
              }}
              onDelete={confirmDeleteProblem}
              selectable={selectMode}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              collectionsById={collectionsById}
            />
          ) : (
            <div className="text-center py-8 text-sm text-muted-foreground">No problems match your search.</div>
          )}
        </>
      )}

      {showProblems && !loading && !error && problems.length === 0 && (
        <div className="text-center py-8 border border-dashed border-border rounded-lg bg-background">
          <div className="bg-primary/10 rounded-full p-3 inline-flex mb-4">
            <Book className="text-primary" size={24} />
          </div>
          <p className="text-muted-foreground mb-4">No problems found</p>
          <Button onClick={() => openNewProblemDialog()}>
            Create Your First Problem
          </Button>
        </div>
      )}

      <ProblemDetailDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        problem={currentProblem}
        isEditing={isEditing}
        setIsEditing={setIsEditing}
        onEdit={handleSaveProblem}
        onClose={() => setDialogOpen(false)}
        onDelete={confirmDeleteProblem}
      />

      <ManageCollectionsDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        collections={collections}
        onCreate={create}
        onRename={rename}
        onDelete={removeCollection}
      />

      <ConfirmDialog
        open={deleteProblemDialogOpen}
        title="Confirm Problem Deletion"
        description={`Are you sure you want to delete the problem "${currentProblem?.title}"? This action cannot be undone.`}
        onCancel={() => setDeleteProblemDialogOpen(false)}
        onConfirm={handleDeleteProblem}
        confirmLabel="Delete"
        cancelLabel="Cancel"
      />
    </div>
  );
};

export default ProblemsSection;
