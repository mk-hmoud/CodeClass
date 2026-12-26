import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import LibraryList from "./LibraryList";
import { Library as LibraryIcon, ChevronDown, ChevronUp, Plus } from "lucide-react";
import LibraryDetailDialog from "./LibraryDetailDialog";
import { Library } from "@/types/Library";
import { useOwnLibraries } from "@/hooks/ownLists";
import { apiErrorMessage } from "@/lib/apiError";
import { getLibraryById } from "@/services/LibraryService";
import { useNavigate } from "react-router-dom";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import LoadError from "@/components/LoadError";
import { toast } from "sonner";

const LibrariesSection = () => {
  const navigate = useNavigate();
  const { items: libraries, loading, error, retry, update, remove } = useOwnLibraries();
  const [showLibraries, setShowLibraries] = useState(true);
  const [currentLibrary, setCurrentLibrary] = useState<Library | null>(null);
  const [deleteLibraryDialogOpen, setDeleteLibraryDialogOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const toggleLibrariesSection = () => {
    setShowLibraries(!showLibraries);
  };

  const openNewLibraryDialog = () => {
    navigate("/instructor/libraries/create");
  };

  const openLibraryDetails = async (library: Library, editing: boolean) => {
    try {
      const full = await getLibraryById(library.libraryId);
      setCurrentLibrary(full);
      setIsEditing(editing);
      setDialogOpen(true);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to load library details"));
    }
  };

  const handleViewLibrary = (library: Library) => {
    openLibraryDetails(library, false);
  };

  const handleEditLibrary = (library: Library) => {
    openLibraryDetails(library, true);
  };

  const confirmDeleteLibrary = (library: Library, e: React.MouseEvent) => {
    e.stopPropagation();
    setCurrentLibrary(library);
    setDeleteLibraryDialogOpen(true);
  };

  const handleSaveLibrary = async (editedLibrary: Library) => {
    if (await update(editedLibrary)) setDialogOpen(false);
  };

  const handleDeleteLibrary = async () => {
    if (currentLibrary && await remove(currentLibrary.libraryId)) {
      setDeleteLibraryDialogOpen(false);
      setDialogOpen(false);
    }
  };

  return (
    <div className="bg-background text-foreground rounded-lg border border-border p-6">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <LibraryIcon size={20} />
            Libraries
          </h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleLibrariesSection}
            aria-label={showLibraries ? "Hide libraries" : "Show libraries"}
          >
            {showLibraries ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </Button>
        </div>
        <Button className="gap-2" onClick={() => openNewLibraryDialog()}>
          <Plus size={16} />
          Create Library
        </Button>
      </div>

      {loading && <div className="text-center py-8">Loading...</div>}
      {error && !loading && <LoadError what="your code libraries" error={error} onRetry={retry} />}

      {showLibraries && libraries.length > 0 && (
        <LibraryList
          libraries={libraries}
          onView={handleViewLibrary}
          onEdit={(library, e) => {
            e.stopPropagation();
            handleEditLibrary(library);
          }}
          onDelete={confirmDeleteLibrary}
        />
      )}

      {showLibraries && !loading && !error && libraries.length === 0 && (
        <div className="text-center py-8 border border-dashed border-border rounded-lg bg-background">
          <div className="bg-primary/10 rounded-full p-3 inline-flex mb-4">
            <LibraryIcon className="text-primary" size={24} />
          </div>
          <p className="text-muted-foreground mb-4">No libraries found</p>
          <Button onClick={() => openNewLibraryDialog()}>
            Create Your First Library
          </Button>
        </div>
      )}

      <LibraryDetailDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        library={currentLibrary}
        isEditing={isEditing}
        setIsEditing={setIsEditing}
        onEdit={handleSaveLibrary}
        onClose={() => setDialogOpen(false)}
        onDelete={confirmDeleteLibrary}
      />

      <ConfirmDialog
        open={deleteLibraryDialogOpen}
        title="Confirm Library Deletion"
        description={`Are you sure you want to delete the library "${currentLibrary?.name}"? Any assignment linking it will lose access to its code. This action cannot be undone.`}
        onCancel={() => setDeleteLibraryDialogOpen(false)}
        onConfirm={handleDeleteLibrary}
        confirmLabel="Delete"
        cancelLabel="Cancel"
      />
    </div>
  );
};

export default LibrariesSection;
