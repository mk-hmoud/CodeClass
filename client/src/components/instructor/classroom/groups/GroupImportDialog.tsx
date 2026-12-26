import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiErrorMessage } from "@/lib/apiError";
import { GroupImportPlan } from "@/lib/groupImport";
import { importGroupRosters } from "@/services/GroupService";

interface Props {
  classroomId: number;
  /** Shown for review; the dialog is open while there is one. */
  plan: GroupImportPlan | null;
  onClose: () => void;
  onImported: () => void;
}

const GroupImportDialog = ({ classroomId, plan, onClose, onImported }: Props) => {
  const [importing, setImporting] = useState(false);

  // One request, applied atomically on the server (creates missing groups + sets
  // every roster in a transaction), so there is no partial-failure state.
  const handleImport = async () => {
    if (!plan) return;
    setImporting(true);
    try {
      const result = await importGroupRosters(classroomId, plan.buckets);
      const assigned = result.assignments.reduce((sum, a) => sum + a.count, 0);
      const notes = [
        result.created.length > 0 ? `created ${result.created.length} new group${result.created.length === 1 ? "" : "s"}` : null,
        plan.unknown > 0 ? `${plan.unknown} not enrolled` : null,
      ].filter(Boolean);
      toast.success(
        `Assigned ${assigned} students across ${result.assignments.length} group${result.assignments.length === 1 ? "" : "s"}` +
          (notes.length > 0 ? ` (${notes.join("; ")})` : "")
      );
      onClose();
      onImported();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to import rosters"));
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={!!plan} onOpenChange={(open) => !open && !importing && onClose()}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import groups from CSV</DialogTitle>
        </DialogHeader>
        {plan && (
          <div className="space-y-4 py-2">
            <p className="text-sm">
              This will assign <span className="font-semibold">{plan.totalStudents}</span> student
              {plan.totalStudents === 1 ? "" : "s"} across{" "}
              <span className="font-semibold">{plan.buckets.length}</span> group
              {plan.buckets.length === 1 ? "" : "s"}
              {plan.newNumbers.length > 0 && (
                <> — <span className="font-semibold text-primary">{plan.newNumbers.length} new</span> will be created</>
              )}
              {plan.existingNumbers.length > 0 && (
                <>, {plan.existingNumbers.length} existing re-filled</>
              )}
              .
            </p>

            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {plan.buckets.map((b) => {
                const isNew = plan.newNumbers.includes(b.groupNumber);
                return (
                  <div
                    key={b.groupNumber}
                    className="flex items-center justify-between text-sm px-3 py-1.5 rounded-md bg-muted/40"
                  >
                    <span className="flex items-center gap-2">
                      Group-{b.groupNumber}
                      {isNew ? (
                        <span className="text-xs uppercase tracking-wide bg-primary/15 text-primary px-1.5 py-0.5 rounded">new</span>
                      ) : (
                        <span className="text-xs uppercase tracking-wide bg-muted text-muted-foreground px-1.5 py-0.5 rounded">existing</span>
                      )}
                    </span>
                    <span className="text-muted-foreground">{b.studentIds.length} student{b.studentIds.length === 1 ? "" : "s"}</span>
                  </div>
                );
              })}
            </div>

            {(plan.unknown > 0 || plan.skipped > 0) && (
              <p className="text-xs text-muted-foreground">
                {[
                  plan.unknown > 0 ? `${plan.unknown} row${plan.unknown === 1 ? "" : "s"} skipped — not in this class` : null,
                  plan.skipped > 0 ? `${plan.skipped} row${plan.skipped === 1 ? "" : "s"} had no lab_group value` : null,
                ].filter(Boolean).join(" · ")}
              </p>
            )}

            {plan.existingNumbers.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Existing groups have their rosters <span className="font-medium">replaced</span>, not appended.
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={importing}>
            Cancel
          </Button>
          <Button onClick={handleImport} disabled={importing}>
            {importing ? "Importing…" : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default GroupImportDialog;
