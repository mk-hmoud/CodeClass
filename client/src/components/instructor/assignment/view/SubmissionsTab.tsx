import { useState } from "react";
import SubmissionDetailsView from "../submission/SubmissionDetailsView";
import SubmissionsList, { Filter, isGraded, shownSubmissions, studentNumber, View } from "../submission/SubmissionsList";
import { useClassroom, useGroups } from "@/hooks/queries";
import { useAddress } from "@/hooks/useAddress";
import { Assignment } from "@/types/Assignment";
import { FullSubmission, GradedSubmission } from "@/types/Submission";

interface Props {
  assignment: Assignment;
  submissions: FullSubmission[];
  /** Hands a confirmed grade up so the owner of `submissions` can patch it. */
  onGraded: (update: GradedSubmission) => void;
}

const FILTERS: Filter[] = ["all", "to-grade", "graded", "missing"];

/** The list of submissions, or the one named in the address. */
const SubmissionsTab = ({ assignment, submissions, onGraded }: Props) => {
  const { classroomId, groupId, grading_method: gradingType, dueDate } = assignment;
  const address = useAddress();
  const [view, setView] = useState<View>({ query: "", sort: "submitted", descending: true });
  const students = useClassroom(classroomId).data?.students ?? [];
  const groups = useGroups(classroomId).data;

  const filter = FILTERS.find((f) => f === address.get("show")) ?? "all";
  const emails = new Map(students.map((s) => [s.student_id, s.email]));
  const numberOf = (studentId: number) => studentNumber(emails.get(studentId));

  const members = groupId ? new Set(groups?.find((g) => g.groupId === groupId)?.roster) : null;
  const handedIn = new Set(submissions.map((s) => s.studentId));
  const missing = students.filter((s) => !handedIn.has(s.student_id) && (!members || members.has(s.student_id)));

  const shown = shownSubmissions(submissions, filter, view, numberOf);
  const open = submissions.find((s) => s.submissionId === Number(address.get("submission")));

  if (open) {
    // The next one to grade in the order of the list, starting again at the top.
    const order = shownSubmissions(submissions, "all", view, numberOf);
    const at = order.indexOf(open);
    const next = [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].find((s) => !isGraded(s));
    return (
      <SubmissionDetailsView
        key={open.submissionId}
        assignmentScore={open.problemPoints ?? assignment.points ?? 0}
        submission={open}
        studentNumber={numberOf(open.studentId)}
        gradingType={gradingType}
        hasNext={!!next}
        onBack={() => address.set({ submission: null })}
        onSubmitGrade={(update, goOn) => {
          onGraded(update);
          address.set({ submission: goOn && next ? String(next.submissionId) : null });
        }}
      />
    );
  }

  return (
    <SubmissionsList
      shown={shown}
      submissions={submissions}
      missing={missing}
      numberOf={numberOf}
      automatic={gradingType === "Automatic"}
      dueDate={dueDate}
      maxPoints={assignment.points ?? 0}
      filter={filter}
      onFilter={(f) => address.set({ show: f === "all" ? null : f })}
      view={view}
      onView={setView}
      linkTo={(id) => `?${new URLSearchParams({ tab: "submissions", ...(filter === "all" ? {} : { show: filter }), submission: String(id) })}`}
    />
  );
};

export default SubmissionsTab;
