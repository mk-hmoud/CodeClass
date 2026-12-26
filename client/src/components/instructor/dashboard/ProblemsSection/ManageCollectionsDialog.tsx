import React, { useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus, Pencil, Trash2, Check, X, FolderOpen } from "lucide-react";
import { ProblemCollection } from "@/services/CollectionService";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  collections: ProblemCollection[];
  /** Each tells the user how it went and gives false if it failed. */
  onCreate: (name: string) => Promise<boolean>;
  onRename: (id: number, name: string) => Promise<boolean>;
  onDelete: (id: number) => Promise<unknown>;
}

const ManageCollectionsDialog: React.FC<Props> = ({
  open, onOpenChange, collections, onCreate, onRename, onDelete,
}) => {
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    if (await onCreate(name)) setNewName("");
    setBusy(false);
  };

  const saveRename = async (id: number) => {
    const name = editName.trim();
    if (!name) return;
    setBusy(true);
    if (await onRename(id, name)) setEditingId(null);
    setBusy(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FolderOpen size={16} /> Collections</DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") create(); }}
            placeholder="New collection name…"
            aria-label="New collection name"
          />
          <Button onClick={create} disabled={busy || !newName.trim()} className="gap-1.5 shrink-0">
            <Plus size={15} /> Add
          </Button>
        </div>

        <div className="mt-2 max-h-[50vh] overflow-y-auto divide-y divide-border border border-border rounded-lg">
          {collections.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No collections yet.</p>
          ) : (
            collections.map((c) => (
              <div key={c.collectionId} className="flex items-center gap-2 px-3 py-2.5">
                {editingId === c.collectionId ? (
                  <>
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") saveRename(c.collectionId); if (e.key === "Escape") setEditingId(null); }}
                      className="h-8"
                      aria-label="Collection name"
                      autoFocus
                    />
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => saveRename(c.collectionId)} disabled={busy} aria-label="Save the name">
                      <Check size={15} className="text-success" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEditingId(null)} aria-label="Cancel">
                      <X size={15} />
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 min-w-0 truncate text-sm">{c.name}</span>
                    <span className="text-xs text-muted-foreground shrink-0">{c.problemCount}</span>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => { setEditingId(c.collectionId); setEditName(c.name); }} aria-label={`Rename ${c.name}`}>
                      <Pencil size={14} />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => onDelete(c.collectionId)} aria-label={`Delete ${c.name}`}>
                      <Trash2 size={14} />
                    </Button>
                  </>
                )}
              </div>
            ))
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">Deleting a collection keeps its problems — it only removes the grouping.</p>
      </DialogContent>
    </Dialog>
  );
};

export default ManageCollectionsDialog;
