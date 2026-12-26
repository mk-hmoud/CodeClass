import React, { useState } from "react";
import { Clock, Edit, Plus, Trash, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import LoadError from "@/components/LoadError";
import RosterButton from "@/components/RosterButton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import GroupFormDialog from "./groups/GroupFormDialog";
import GroupImportDialog from "./groups/GroupImportDialog";
import GroupRosterDialog from "./groups/GroupRosterDialog";
import { keys, useGroups, useReload } from "@/hooks/queries";
import { apiErrorMessage } from "@/lib/apiError";
import { DAYS } from "@/lib/dates";
import { GroupImportPlan, planGroupImport } from "@/lib/groupImport";
import { RosterRow } from "@/lib/roster";
import { deleteGroup } from "@/services/GroupService";
import { ClassroomStudent } from "@/types/Classroom";
import { LabGroup } from "@/types/Group";

interface Props {
  classroomId: number;
  students: ClassroomStudent[];
}

const scheduleLabel = (group: LabGroup) => {
  if (group.dayOfWeek == null) return null;
  const day = DAYS[group.dayOfWeek];
  const time = group.startTime && group.endTime ? ` ${group.startTime.slice(0, 5)}–${group.endTime.slice(0, 5)}` : "";
  return `${day}${time}`;
};

const GroupsTab: React.FC<Props> = ({ classroomId, students }) => {
  const { data, isPending: loading, error, refetch } = useGroups(classroomId);
  const groups = data ?? [];
  const reload = useReload();
  const reloadGroups = () => void reload(keys.groups(classroomId));
  const [formOpen, setFormOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<LabGroup | null>(null);
  const [rosterGroup, setRosterGroup] = useState<LabGroup | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LabGroup | null>(null);
  const [importPlan, setImportPlan] = useState<GroupImportPlan | null>(null);

  const openForm = (group: LabGroup | null) => {
    setEditingGroup(group);
    setFormOpen(true);
  };

  const handleDeleteGroup = async () => {
    if (!deleteTarget) return;
    try {
      await deleteGroup(deleteTarget.groupId);
      toast.success("Group deleted");
      setDeleteTarget(null);
      reloadGroups();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to delete group"));
    }
  };

  // Nothing is applied until the instructor has seen the plan and confirms.
  const handleRoster = (rows: RosterRow[]) => {
    const plan = planGroupImport(rows, students, groups);
    if ("error" in plan) toast.error(plan.error);
    else setImportPlan(plan);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-lg flex items-center gap-2">
            <Users size={18} />
            Lab Groups
          </h2>
          <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
            {groups.length}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RosterButton
            variant="outline"
            className="gap-2"
            onStudents={handleRoster}
            disabled={students.length === 0}
            title={students.length === 0 ? "Enroll students first" : "Create groups and assign rosters from a CSV with a lab_group column"}
          >
            <Upload size={16} />
            Groups from CSV
          </RosterButton>
          <Button variant="outline" className="gap-2" onClick={() => openForm(null)}>
            <Plus size={16} />
            Create Group
          </Button>
        </div>
      </div>

      {loading && <div className="text-center py-8">Loading...</div>}

      {!data && error && <LoadError what="the lab groups" error={error} onRetry={refetch} />}

      {data?.length === 0 && (
        <div className="text-center py-12 border border-dashed border-border rounded-xl bg-muted/10 px-6">
          <p className="text-muted-foreground mb-1">
            No groups yet. Groups are optional — set them up for per-time-slot attendance
            rosters or assignment variants.
          </p>
          <p className="text-sm text-muted-foreground mb-5">
            Fastest way: upload the scheduling CSV you used to enrol students, with a{" "}
            <code className="text-xs bg-muted px-1 py-0.5 rounded">lab_group</code> column holding
            each student's group number. It creates every group and assigns everyone in one step.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <RosterButton
              className="gap-2"
              onStudents={handleRoster}
              disabled={students.length === 0}
              title={students.length === 0 ? "Enroll students first" : undefined}
            >
              <Upload size={16} />
              Import Groups from CSV
            </RosterButton>
            <Button variant="outline" onClick={() => openForm(null)}>
              Create One Manually
            </Button>
          </div>
          <div className="mt-5 text-left inline-block">
            <p className="text-xs text-muted-foreground mb-1">Expected columns:</p>
            <pre className="text-xs bg-muted/60 rounded-md px-3 py-2 overflow-x-auto">{`first_name,last_name,student_number,lab_group
Ada,Lovelace,23175026,1
Alan,Turing,23175027,3`}</pre>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {groups.map((group) => (
          <Card key={group.groupId} className="bg-card border-border">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <h3 className="font-semibold">{group.name}</h3>
                <div className="text-xs text-muted-foreground flex items-center gap-3 mt-1">
                  {scheduleLabel(group) && (
                    <span className="flex items-center gap-1">
                      <Clock size={12} />
                      {scheduleLabel(group)}
                    </span>
                  )}
                  <span>{group.roster?.length ?? 0} students</span>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setRosterGroup(group)}>
                  Manage Roster
                </Button>
                <Button variant="outline" size="icon" onClick={() => openForm(group)} aria-label="Edit Group">
                  <Edit size={16} />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="text-destructive"
                  onClick={() => setDeleteTarget(group)}
                  aria-label="Delete Group"
                >
                  <Trash size={16} />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <GroupFormDialog
        open={formOpen}
        classroomId={classroomId}
        group={editingGroup}
        onClose={() => setFormOpen(false)}
        onSaved={reloadGroups}
      />
      <GroupRosterDialog group={rosterGroup} students={students} onClose={() => setRosterGroup(null)} onSaved={reloadGroups} />
      <GroupImportDialog classroomId={classroomId} plan={importPlan} onClose={() => setImportPlan(null)} onImported={reloadGroups} />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Confirm Group Deletion"
        description={`Are you sure you want to delete the group "${deleteTarget?.name}"? Any assignments linked to it will become classroom-wide, and its attendance history will be removed. This action cannot be undone.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteGroup}
        confirmLabel="Delete"
        cancelLabel="Cancel"
      />
    </div>
  );
};

export default GroupsTab;
