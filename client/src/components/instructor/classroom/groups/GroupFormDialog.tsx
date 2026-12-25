import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiErrorMessage } from "@/lib/apiError";
import { createGroup, updateGroup } from "@/services/GroupService";
import { LabGroup } from "@/types/Group";

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const NO_DAY_VALUE = "none";

interface FormProps {
  classroomId: number;
  /** The group to change; without one a new group is made. */
  group: LabGroup | null;
  onClose: () => void;
  onSaved: () => void;
}

/** Lives inside the dialog, so every opening starts from the group as it is. */
const GroupForm = ({ classroomId, group, onClose, onSaved }: FormProps) => {
  const [form, setForm] = useState({
    name: group?.name ?? "",
    dayOfWeek: group?.dayOfWeek != null ? String(group.dayOfWeek) : NO_DAY_VALUE,
    startTime: group?.startTime ?? "",
    endTime: group?.endTime ?? "",
  });

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error("Group name is required");
      return;
    }

    const payload = {
      classroomId,
      name: form.name.trim(),
      dayOfWeek: form.dayOfWeek === NO_DAY_VALUE ? undefined : Number(form.dayOfWeek),
      startTime: form.startTime || undefined,
      endTime: form.endTime || undefined,
    };

    try {
      if (group) await updateGroup(group.groupId, payload);
      else await createGroup(payload);
      toast.success(group ? "Group updated" : "Group created");
      onClose();
      onSaved();
    } catch (error) {
      toast.error(apiErrorMessage(error, group ? "Failed to update group" : "Failed to create group"));
    }
  };

  return (
    <>
      <div className="space-y-4 py-2">
        <div>
          <Label htmlFor="group-name">
            Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="group-name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="e.g. Monday PM"
            className="mt-2"
          />
        </div>
        <div>
          <Label htmlFor="group-day">Day of week</Label>
          <Select value={form.dayOfWeek} onValueChange={(value) => setForm({ ...form, dayOfWeek: value })}>
            <SelectTrigger id="group-day" className="mt-2">
              <SelectValue placeholder="Not set" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_DAY_VALUE}>Not set</SelectItem>
              {DAYS.map((day, index) => (
                <SelectItem key={day} value={String(index)}>
                  {day}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="group-start">Start time</Label>
            <Input
              id="group-start"
              type="time"
              value={form.startTime}
              onChange={(e) => setForm({ ...form, startTime: e.target.value })}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="group-end">End time</Label>
            <Input
              id="group-end"
              type="time"
              value={form.endTime}
              onChange={(e) => setForm({ ...form, endTime: e.target.value })}
              className="mt-2"
            />
          </div>
        </div>
      </div>
      <DialogFooter>
        <Button onClick={handleSave}>{group ? "Save Changes" : "Create Group"}</Button>
      </DialogFooter>
    </>
  );
};

const GroupFormDialog = ({ open, ...form }: FormProps & { open: boolean }) => (
  <Dialog open={open} onOpenChange={(next) => !next && form.onClose()}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{form.group ? "Edit Group" : "Create Group"}</DialogTitle>
      </DialogHeader>
      <GroupForm {...form} />
    </DialogContent>
  </Dialog>
);

export default GroupFormDialog;
