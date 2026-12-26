import { ArrowDown, ArrowUp, ChevronRight, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/dates";
import { formatScore } from "@/lib/scores";
import { cn } from "@/lib/utils";
import { ClassroomStudent } from "@/types/Classroom";
import { FullSubmission } from "@/types/Submission";

export type Filter = "all" | "to-grade" | "graded" | "missing";
export type SortKey = "student" | "submitted" | "score";
export interface View { query: string; sort: SortKey; descending: boolean }

/** A student's number: the part of the login email before the @. */
export const studentNumber = (email?: string): string => email?.split("@")[0] ?? "";

const scoreOf = (s: FullSubmission) => s.finalScore ?? s.manualScore ?? s.autoScore ?? null;
export const isGraded = (s: FullSubmission) => s.gradingStatus === "graded";

const valueOf: Record<SortKey, (s: FullSubmission) => string | number> = {
  student: (s) => (s.studentName ?? "").toLowerCase(),
  submitted: (s) => new Date(s.submittedAt).getTime(),
  score: (s) => { const score = scoreOf(s); return score === null ? -1 : Number(score); },
};

/** The submissions under this filter and search, in the order of the table. */
export const shownSubmissions = (submissions: FullSubmission[], filter: Filter, view: View, numberOf: (studentId: number) => string) => {
  const query = view.query.trim().toLowerCase();
  const value = valueOf[view.sort];
  return submissions
    .filter((s) => filter === "all" || (filter === "graded") === isGraded(s))
    .filter((s) => !query || s.studentName?.toLowerCase().includes(query) || numberOf(s.studentId).includes(query))
    .sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      return (x < y ? -1 : x > y ? 1 : 0) * (view.descending ? -1 : 1);
    });
};

const StatusBadge = ({ submission, automatic }: { submission: FullSubmission; automatic: boolean }) =>
  isGraded(submission) || (automatic && submission.gradingStatus === "system graded")
    ? <Badge variant="outline" className="border-success/30 bg-success/10 text-success">Graded</Badge>
    : <Badge variant="outline" className="border-warning/30 bg-warning/10 text-warning">{automatic ? "Not graded" : "To grade"}</Badge>;

interface Props {
  /** Already filtered and sorted; see shownSubmissions. */
  shown: FullSubmission[];
  submissions: FullSubmission[];
  /** The students who should have handed something in but did not. */
  missing: ClassroomStudent[];
  numberOf: (studentId: number) => string;
  automatic: boolean;
  dueDate?: string | null;
  maxPoints: number;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  view: View;
  onView: (view: View) => void;
  /** The address of a submission. */
  linkTo: (submissionId: number) => string;
}

const SubmissionsList = ({ shown, submissions, missing, numberOf, automatic, dueDate, maxPoints, filter, onFilter, view, onView, linkTo }: Props) => {
  const severalProblems = new Set(submissions.map((s) => s.problemId)).size > 1;
  const graded = submissions.filter(isGraded).length;
  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: submissions.length },
    // Automatic grading leaves nothing for the instructor to do.
    ...(automatic ? [] : [
      { id: "to-grade" as const, label: "To grade", count: submissions.length - graded },
      { id: "graded" as const, label: "Graded", count: graded },
    ]),
    { id: "missing", label: "Not submitted", count: missing.length },
  ];
  const query = view.query.trim().toLowerCase();
  const missingShown = missing.filter((s) => !query || s.name.toLowerCase().includes(query) || studentNumber(s.email).includes(query));

  const column = (key: SortKey, label: string, className?: string) => {
    const active = view.sort === key;
    const Arrow = view.descending ? ArrowDown : ArrowUp;
    return (
      <th className={cn("px-4 py-2 font-medium", className)} aria-sort={active ? (view.descending ? "descending" : "ascending") : "none"}>
        <button
          type="button"
          onClick={() => onView({ ...view, sort: key, descending: active ? !view.descending : key !== "student" })}
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          {label}{active && <Arrow size={12} />}
        </button>
      </th>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Show">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => onFilter(f.id)}
              className={cn("rounded-full border px-3 py-1 text-sm transition-colors",
                filter === f.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted")}
            >
              {f.label} <span className="ml-0.5 text-xs">{f.count}</span>
            </button>
          ))}
        </div>
        <div className="relative sm:ml-auto sm:w-64">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input
            aria-label="Search by name or student number"
            placeholder="Name or student number…"
            value={view.query}
            onChange={(e) => onView({ ...view, query: e.target.value })}
            className="pl-9 h-9"
          />
        </div>
      </div>

      {filter === "missing" ? (
        missingShown.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">{query ? "Nobody matches your search." : "Everyone has submitted something."}</p>
        ) : (
          <ul className="bg-card border border-border rounded-xl divide-y divide-border">
            {missingShown.map((s) => (
              <li key={s.student_id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="font-medium">{s.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{studentNumber(s.email)}</span>
              </li>
            ))}
          </ul>
        )
      ) : shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          {query ? "Nobody matches your search." : filter === "to-grade" ? "Nothing left to grade." : "No submissions yet."}
        </p>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-border bg-muted/30 text-xs text-muted-foreground">
              <tr>
                {column("student", "Student")}
                {severalProblems && <th className="hidden sm:table-cell px-4 py-2 font-medium">Problem</th>}
                {column("submitted", "Submitted", "hidden md:table-cell")}
                <th className="hidden sm:table-cell px-4 py-2 font-medium">Status</th>
                {column("score", "Score")}
                <th className="w-8"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((s) => {
                const late = !!dueDate && new Date(s.submittedAt) > new Date(dueDate);
                return (
                  <tr key={s.submissionId} className="relative hover:bg-muted/30">
                    <td className="px-4 py-3">
                      {/* The link covers the whole row. */}
                      <Link to={linkTo(s.submissionId)} className="font-medium after:absolute after:inset-0 hover:text-primary">{s.studentName}</Link>
                      <div className="text-xs text-muted-foreground">
                        <span className="tabular-nums">{numberOf(s.studentId)}</span>
                        {severalProblems && <span className="sm:hidden"> · {s.problemTitle}</span>}
                      </div>
                    </td>
                    {severalProblems && <td className="hidden sm:table-cell px-4 py-3">{s.problemTitle}</td>}
                    <td className="hidden md:table-cell px-4 py-3 text-xs">
                      {formatDateTime(s.submittedAt)}
                      {late && <Badge variant="outline" className="ml-2 border-warning/30 text-warning">Late</Badge>}
                    </td>
                    <td className="hidden sm:table-cell px-4 py-3"><StatusBadge submission={s} automatic={automatic} /></td>
                    <td className="px-4 py-3 tabular-nums">
                      <span className="font-semibold">{formatScore(scoreOf(s))}</span>
                      <span className="text-xs text-muted-foreground">/{s.problemPoints ?? maxPoints}</span>
                    </td>
                    <td className="pr-3"><ChevronRight size={16} className="text-muted-foreground" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default SubmissionsList;
