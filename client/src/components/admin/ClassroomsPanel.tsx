import { useState } from "react";
import { BookOpen, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import AdminPanel, { AdminTable } from "./AdminPanel";
import EnrollStudentsDialog from "./EnrollStudentsDialog";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { keys, useReload } from "@/hooks/queries";
import { apiErrorMessage } from "@/lib/apiError";
import { cn } from "@/lib/utils";
import { ClassroomSummary, deleteClassroomAdmin, UserSummary } from "@/services/AdminService";

interface Props {
  classrooms: ClassroomSummary[];
  users: UserSummary[];
  loading: boolean;
}

const ClassroomsPanel = ({ classrooms, users, loading }: Props) => {
  const reload = useReload();
  const [enrollInto, setEnrollInto] = useState<number | null>(null);

  const [toDelete, setToDelete] = useState<ClassroomSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteClassroomAdmin(toDelete.classroom_id);
      toast.success(`Class ${toDelete.classroom_name} deleted`);
      setToDelete(null);
      void reload(keys.admin);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to delete the class"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <AdminPanel
        icon={BookOpen}
        title="All classes"
        description="Every class on the platform."
        loading={loading}
        empty={classrooms.length === 0 && "No classes yet."}
      >
        <AdminTable columns={["Name", "Code", "Instructor", "Students", "Status"]}>
          {classrooms.map((c) => (
            <tr key={c.classroom_id} className="hover:bg-muted/50 transition-colors">
              <td className="px-4 py-3 font-medium">{c.classroom_name}</td>
              <td className="px-4 py-3 font-mono text-muted-foreground">{c.classroom_code}</td>
              <td className="px-4 py-3">
                <div>{c.instructor_name}</div>
                <div className="text-xs text-muted-foreground">{c.instructor_email}</div>
              </td>
              <td className="px-4 py-3">{c.student_count}</td>
              <td className="px-4 py-3 capitalize">
                <span className={cn("inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize",
                  c.status === 'active' ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning')}>
                  {c.status}
                </span>
              </td>
              <td className="px-4 py-3 text-right">
                <div className="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setEnrollInto(c.classroom_id)}
                    className="h-8 w-8 text-info hover:text-info hover:bg-info/10"
                    title="Add students"
                    aria-label={`Add students to ${c.classroom_name}`}
                  >
                    <UserPlus size={16} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setToDelete(c)}
                    className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                    title="Delete class"
                    aria-label={`Delete ${c.classroom_name}`}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </AdminTable>
      </AdminPanel>
      <ConfirmDialog
        open={toDelete !== null}
        title={`Delete ${toDelete?.classroom_name ?? "this class"}?`}
        description="Its assignments, submissions and grades are deleted too. This cannot be undone."
        confirmLabel={deleting ? "Deleting…" : "Delete class"}
        loading={deleting}
        onCancel={() => { if (!deleting) setToDelete(null); }}
        onConfirm={() => void handleDelete()}
      />
      <EnrollStudentsDialog classroomId={enrollInto} users={users} onClose={() => setEnrollInto(null)} />
    </>
  );
};

export default ClassroomsPanel;
