import { useState } from "react";
import { BookOpen, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import AdminPanel, { AdminTable } from "./AdminPanel";
import EnrollStudentsDialog from "./EnrollStudentsDialog";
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

  const handleDelete = async (id: number, name: string) => {
    if (!window.confirm(`Are you sure you want to delete classroom ${name}?`)) return;
    try {
      await deleteClassroomAdmin(id);
      toast.success(`Classroom ${name} deleted successfully`);
      void reload(keys.admin);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to delete classroom"));
    }
  };

  return (
    <>
      <AdminPanel
        icon={BookOpen}
        title="All Classrooms"
        description="Oversight of all platform classrooms."
        loading={loading}
        empty={classrooms.length === 0 && "No classrooms found."}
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
                    onClick={() => handleDelete(c.classroom_id, c.classroom_name)}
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
      <EnrollStudentsDialog classroomId={enrollInto} users={users} onClose={() => setEnrollInto(null)} />
    </>
  );
};

export default ClassroomsPanel;
