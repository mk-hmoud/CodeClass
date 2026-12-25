import { STUDENT_EMAIL_FOR, RosterRow } from "@/lib/roster";
import { GroupRosterBucket } from "@/services/GroupService";
import { ClassroomStudent } from "@/types/Classroom";
import { LabGroup } from "@/types/Group";

/** What a scheduling CSV would do to the groups of a class. */
export interface GroupImportPlan {
  buckets: GroupRosterBucket[];
  newNumbers: number[];      // group numbers that don't exist yet (will be created)
  existingNumbers: number[]; // group numbers matched to an existing group
  totalStudents: number;
  unknown: number;           // rows whose student_number isn't enrolled here
  skipped: number;           // rows with no usable lab_group value
}

// The scheduling PDFs name groups "Group-1".."Group-6" and carry a matching
// `lab_group` number per student, so a group is matched to a CSV value by the
// number in its name. Any naming works as long as it contains that number
// ("Group-3", "Lab 3", "3"); a group whose name has no number is skipped and
// reported rather than guessed at.
const groupNumberOf = (name = ""): number | null => {
  const m = name.match(/\d+/);
  return m ? Number(m[0]) : null;
};

/**
 * Which groups the scheduling CSV (first_name,last_name,student_number,
 * lab_group) would create or fill again, and how many students land where.
 * Groups need not exist first: the import creates "Group-N" for any lab_group
 * number without one. Gives the reason when the file cannot be used.
 */
export const planGroupImport = (
  rows: RosterRow[],
  students: ClassroomStudent[],
  groups: LabGroup[]
): GroupImportPlan | { error: string } => {
  const studentIdByEmail = new Map(students.map((s) => [s.email, s.student_id]));
  const idsByGroupNumber = new Map<number, number[]>();
  let unknown = 0;
  let skipped = 0;

  for (const row of rows) {
    const groupNumber = groupNumberOf(row.lab_group);
    if (groupNumber === null) {
      skipped++;
      continue;
    }
    const studentId = studentIdByEmail.get(STUDENT_EMAIL_FOR(row.student_number));
    if (studentId === undefined) {
      unknown++;
      continue;
    }
    idsByGroupNumber.set(groupNumber, [...(idsByGroupNumber.get(groupNumber) ?? []), studentId]);
  }

  if (skipped === rows.length) {
    return { error: "No lab_group column found. Add a lab_group column with each student's group number." };
  }
  if (idsByGroupNumber.size === 0) {
    return { error: "None of the students in the CSV are enrolled in this classroom." };
  }

  const buckets = [...idsByGroupNumber.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([groupNumber, studentIds]) => ({ groupNumber, studentIds }));
  const existing = new Set(groups.map((g) => groupNumberOf(g.name)));
  const numbers = buckets.map((b) => b.groupNumber);

  return {
    buckets,
    newNumbers: numbers.filter((n) => !existing.has(n)),
    existingNumbers: numbers.filter((n) => existing.has(n)),
    totalStudents: buckets.reduce((sum, b) => sum + b.studentIds.length, 0),
    unknown,
    skipped,
  };
};
