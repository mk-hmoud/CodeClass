import { useState } from "react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { keys, useReload } from "@/hooks/queries";
import { apiErrorMessage } from "@/lib/apiError";
import { deleteAssignment } from "@/services/AssignmentService";

interface Props {
  /** The assignment to ask about; null keeps the dialog closed. */
  assignment: { assignmentId: number; title: string } | null;
  /** How many submissions go with it, where the page knows. */
  submissionCount?: number;
  onClose: () => void;
  onDeleted?: () => void;
}

const whatIsLost = (count?: number) =>
  count === undefined ? "All its submissions and grades are deleted too."
    : count === 0 ? "It has no submissions."
    : count === 1 ? "Its 1 submission and grade are deleted too."
    : `Its ${count} submissions and their grades are deleted too.`;

/** Asks before an assignment is deleted, and deletes it. */
const DeleteAssignmentDialog = ({ assignment, submissionCount, onClose, onDeleted }: Props) => {
  const reload = useReload();
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!assignment) return;
    setDeleting(true);
    try {
      await deleteAssignment(assignment.assignmentId);
      toast.success("Assignment deleted");
      onClose();
      onDeleted?.();
      await reload(keys.classrooms);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to delete assignment"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ConfirmDialog
      open={!!assignment}
      title="Delete assignment?"
      description={`"${assignment?.title}" will be deleted. ${whatIsLost(submissionCount)} This cannot be undone.`}
      confirmLabel={deleting ? "Deleting…" : "Delete assignment"}
      loading={deleting}
      onCancel={() => { if (!deleting) onClose(); }}
      onConfirm={() => void handleDelete()}
    />
  );
};

export default DeleteAssignmentDialog;
