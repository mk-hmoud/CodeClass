import { useMemo, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import RosterButton from "@/components/RosterButton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { keys, useReload } from "@/hooks/queries";
import { apiErrorMessage } from "@/lib/apiError";
import { RosterRow, STUDENT_EMAIL_FOR } from "@/lib/roster";
import { adminBulkEnrollStudents, UserSummary } from "@/services/AdminService";

interface FormProps {
  classroomId: number;
  users: UserSummary[];
  onClose: () => void;
}

/** Lives inside the dialog, so every opening starts with nothing selected. */
const EnrollStudentsForm = ({ classroomId, users, onClose }: FormProps) => {
  const reload = useReload();
  const [selected, setSelected] = useState<Set<string>>(new Set()); // by email
  const [search, setSearch] = useState("");
  const [enrolling, setEnrolling] = useState(false);

  // Shared by the list, the empty state and the select-all control, so all three
  // agree on what "the students you're looking at" means while a search is active.
  const found = useMemo(
    () =>
      users.filter(
        (u) =>
          u.role === "student" &&
          (u.email.includes(search) ||
            u.first_name?.toLowerCase().includes(search.toLowerCase()) ||
            u.last_name?.toLowerCase().includes(search.toLowerCase()))
      ),
    [users, search]
  );

  // Select-all acts on the students found, not every student, so searching
  // "2512" and selecting all adds just those -- and leaves selections made
  // under a previous search untouched.
  const select = (students: UserSummary[], checked: boolean) => {
    const next = new Set(selected);
    for (const { email } of students) {
      if (checked) next.add(email);
      else next.delete(email);
    }
    setSelected(next);
  };

  // Enrolling a course means picking its ~170 students out of every student on
  // the platform, which no amount of searching makes tractable. The roster CSV
  // already names exactly the right cohort, so reuse it as the selection: match
  // each row back to the account bulk import created and tick those boxes. The
  // admin still reviews and presses Add -- this only replaces the clicking.
  const selectRoster = (rows: RosterRow[]) => {
    const wanted = new Set(rows.map(r => STUDENT_EMAIL_FOR(r.student_number)));
    const known = new Set(users.filter(u => u.role === "student").map(u => u.email));
    const matched = [...wanted].filter(email => known.has(email));
    const missing = wanted.size - matched.length;

    setSelected(new Set(matched));

    if (matched.length === 0) {
      toast.error(`None of the ${wanted.size} students in this roster have accounts yet. Import the CSV from the Users tab first.`);
    } else if (missing > 0) {
      toast.warning(`Selected ${matched.length} of ${wanted.size}. ${missing} have no account yet -- import the CSV from the Users tab first.`);
    } else {
      toast.success(`Selected all ${matched.length} students from this roster.`);
    }
  };

  const handleEnroll = async () => {
    if (selected.size === 0) {
      toast.error("Please select at least one student");
      return;
    }
    setEnrolling(true);
    try {
      const { enrolled } = await adminBulkEnrollStudents(classroomId, [...selected]);
      const already = selected.size - enrolled;
      toast.success(`Added ${enrolled} student${enrolled === 1 ? "" : "s"}` + (already > 0 ? `; ${already} already in the class.` : "."));
      onClose();
      void reload(keys.admin);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to add the students"));
    }
    setEnrolling(false);
  };

  return (
    <>
      <div className="flex-1 overflow-hidden flex flex-col gap-4 py-4">
        <div className="flex items-center gap-2">
          <Input aria-label="Search students" placeholder="Search students..." value={search} onChange={e => setSearch(e.target.value)} />
          <RosterButton variant="outline" className="shrink-0 gap-2" onStudents={selectRoster} disabled={enrolling}>
            <Upload size={15} />
            From roster
          </RosterButton>
        </div>
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center space-x-2">
            <Checkbox
              id="select-all-students"
              checked={found.length > 0 && found.every((s) => selected.has(s.email))}
              disabled={found.length === 0}
              onCheckedChange={(checked) => select(found, checked === true)}
            />
            <label htmlFor="select-all-students" className="cursor-pointer text-sm font-medium leading-none">
              Select all {found.length}{search && " matching"}
            </label>
          </div>
          <span className="text-muted-foreground text-xs">
            {selected.size} selected
          </span>
        </div>
        <div className="flex-1 overflow-y-auto border rounded-md p-2 space-y-2 max-h-[40vh]">
          {found.map(student => (
            <div key={student.user_id} className="flex items-center space-x-2 p-2 hover:bg-muted/50 rounded-md">
              <Checkbox
                id={`student-${student.user_id}`}
                checked={selected.has(student.email)}
                onCheckedChange={(checked) => select([student], checked === true)}
              />
              <label htmlFor={`student-${student.user_id}`} className="flex-1 cursor-pointer text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                {student.first_name} {student.last_name} <span className="text-muted-foreground font-normal">({student.email})</span>
              </label>
            </div>
          ))}
          {found.length === 0 && (
            <div className="text-center text-muted-foreground py-4">No students found.</div>
          )}
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={handleEnroll} disabled={enrolling || selected.size === 0}>Add {selected.size} student{selected.size === 1 ? "" : "s"}</Button>
      </DialogFooter>
    </>
  );
};

/** Open while there is a classroom to enroll into. */
const EnrollStudentsDialog = ({ classroomId, users, onClose }: Omit<FormProps, "classroomId"> & { classroomId: number | null }) => (
  <Dialog open={classroomId !== null} onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="sm:max-w-md max-h-[80vh] flex flex-col">
      <DialogHeader>
        <DialogTitle>Add students</DialogTitle>
        <DialogDescription>
          Pick who joins this class.
        </DialogDescription>
      </DialogHeader>
      {classroomId !== null && <EnrollStudentsForm classroomId={classroomId} users={users} onClose={onClose} />}
    </DialogContent>
  </Dialog>
);

export default EnrollStudentsDialog;
