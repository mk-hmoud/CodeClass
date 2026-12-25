import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiErrorMessage } from "@/lib/apiError";
import { setGroupRoster } from "@/services/GroupService";
import { ClassroomStudent } from "@/types/Classroom";
import { LabGroup } from "@/types/Group";

interface FormProps {
  group: LabGroup;
  students: ClassroomStudent[];
  onClose: () => void;
  onSaved: () => void;
}

/** Lives inside the dialog, so every opening starts from the current roster. */
const RosterForm = ({ group, students, onClose, onSaved }: FormProps) => {
  const [selection, setSelection] = useState<Set<number>>(new Set(group.roster ?? []));

  const toggle = (studentId: number) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const handleSave = async () => {
    try {
      await setGroupRoster(group.groupId, Array.from(selection));
      toast.success("Roster updated");
      onClose();
      onSaved();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to update roster"));
    }
  };

  return (
    <>
      <div className="space-y-2 py-2">
        {students.length === 0 && (
          <p className="text-sm text-muted-foreground">No students enrolled in this classroom yet.</p>
        )}
        {students.map((s) => (
          <label
            key={s.student_id}
            className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-muted/40 cursor-pointer"
          >
            <Checkbox checked={selection.has(s.student_id)} onCheckedChange={() => toggle(s.student_id)} />
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{s.name}</p>
              <p className="text-xs text-muted-foreground truncate">{s.email}</p>
            </div>
          </label>
        ))}
      </div>
      <DialogFooter>
        <Button onClick={handleSave}>Save Roster</Button>
      </DialogFooter>
    </>
  );
};

/** Open while there is a group. */
const GroupRosterDialog = ({ group, ...form }: Omit<FormProps, "group"> & { group: LabGroup | null }) => (
  <Dialog open={!!group} onOpenChange={(open) => !open && form.onClose()}>
    <DialogContent className="max-h-[80vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Roster — {group?.name}</DialogTitle>
      </DialogHeader>
      {group && <RosterForm group={group} {...form} />}
    </DialogContent>
  </Dialog>
);

export default GroupRosterDialog;
