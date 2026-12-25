import React, { useEffect, useState, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft, CheckCircle, BookOpen, GraduationCap, Clock,
  AlertCircle, FileText, Eye, ChevronRight, Zap, Timer, ListChecks,
} from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { getClassroomById } from "@/services/ClassroomService";
import { getQuizzesByClassroom, getMySession } from "@/services/QuizService";
import { Classroom } from "@/types/Classroom";
import { Assignment } from "@/types/Assignment";
import { QuizListItem } from "@/types/Quiz";
import { QUIZZES_ENABLED } from "@/lib/features";
import { toast } from "sonner";

// ── Accent palette (mirrors StudentDashboard) ─────────────────────────────────
const ACCENTS = [
  "#3b82f6", "#8b5cf6", "#10b981", "#f59e0b",
  "#ef4444", "#06b6d4", "#6366f1", "#f97316",
];
const getAccent = (id: number) => ACCENTS[id % ACCENTS.length];

type Filter = "all" | "completed" | "pending";

// ── Helpers ───────────────────────────────────────────────────────────────────
const fmtDate = (d: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(d));

const hoursLeft = (d: string) => (new Date(d).getTime() - Date.now()) / 3_600_000;

const daysLeft = (d: string) => Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);

// ── Skeleton ──────────────────────────────────────────────────────────────────
const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn("animate-pulse rounded-lg bg-muted", className)} />
);

// Completed = the student has submitted every problem in the assignment. For a
// single-problem assignment this is just "submitted". problemCount /
// submittedProblemCount come from the student list endpoint.
const assignmentCompleted = (a: Assignment): boolean => {
  const total = a.problemCount ?? 1;
  const solved = a.submittedProblemCount ?? (a.submitted ? total : 0);
  return total > 0 ? solved >= total : !!a.submitted;
};

// ── Assignment card ───────────────────────────────────────────────────────────
const AssignmentCard = ({
  assignment,
  accent,
  onClick,
}: {
  assignment: Assignment;
  accent: string;
  onClick: () => void;
}) => {
  // Progress across the problem set. "completed" = every problem submitted;
  // "inProgress" = some but not all (only meaningful for multi-problem).
  const problemCount = assignment.problemCount ?? 1;
  const isMulti = problemCount > 1;
  const solved = assignment.submittedProblemCount ?? (assignment.submitted ? problemCount : 0);
  const completed = assignmentCompleted(assignment);
  const inProgress = isMulti && solved > 0 && !completed;
  const engaged = completed || inProgress;

  const expired =
    !completed && !!assignment.dueDate && hoursLeft(assignment.dueDate.toString()) < 0;
  const urgent =
    !completed && !expired && !!assignment.dueDate && hoursLeft(assignment.dueDate.toString()) < 24;

  const borderColor = completed ? "hsl(var(--success))" : inProgress ? accent : expired ? "hsl(var(--destructive))" : urgent ? "hsl(var(--warning))" : accent;

  const statusBadge = completed ? (
    <Badge variant="success" className="text-[11px]">Completed</Badge>
  ) : inProgress ? (
    <Badge className="bg-primary/10 text-primary border-primary/20 border text-[11px]">{solved}/{problemCount} solved</Badge>
  ) : expired ? (
    <Badge className="bg-destructive/15 text-destructive border-destructive/30 border text-[11px]">Expired</Badge>
  ) : urgent ? (
    <Badge variant="warning" className="text-[11px]">Due soon</Badge>
  ) : (
    <Badge className="bg-primary/10 text-primary border-primary/20 border text-[11px]">Active</Badge>
  );

  const buttonLabel = completed
    ? "View Feedback"
    : inProgress
    ? "Continue"
    : expired
    ? "View (Late)"
    : "Solve";

  const ButtonIcon = completed ? FileText : expired ? Eye : ChevronRight;

  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ duration: 0.15 }}
      onClick={onClick}
      className="group cursor-pointer bg-card border border-border rounded-xl overflow-hidden hover:shadow-md transition-all duration-200"
      style={{ borderLeftWidth: 3, borderLeftColor: borderColor }}
    >
      <div className="p-4">
        {/* Top row */}
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            {completed && <CheckCircle size={14} className="text-success shrink-0" />}
            {expired && <AlertCircle size={14} className="text-destructive shrink-0" />}
            {urgent && !completed && <Clock size={14} className="text-warning shrink-0" />}
            <h3 className="font-medium text-sm leading-tight truncate">{assignment.title}</h3>
          </div>
          {statusBadge}
        </div>

        {/* Meta row */}
        <div className="flex items-center justify-between text-xs text-muted-foreground mb-3">
          <span>
            <span className="font-semibold text-foreground">{assignment.points ?? "—"}</span> pts
          </span>
          <span>
            {assignment.dueDate ? fmtDate(assignment.dueDate.toString()) : "No due date"}
          </span>
        </div>

        {/* Multi-problem progress */}
        {isMulti && !completed && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-3">
            <ListChecks size={12} />
            <span>{solved}/{problemCount} problems submitted</span>
          </div>
        )}

        {/* Grade box (shown once the student has engaged with the assignment) */}
        {engaged && (
          <div className="rounded-lg bg-success/[0.08] border border-success/20 px-3 py-2 flex items-center justify-between mb-3">
            <span className="text-xs text-success">{completed ? "Grade" : "Grade so far"}</span>
            <span className="text-sm font-bold text-success">
              {assignment.finalScore != null
                ? `${assignment.finalScore}/${assignment.points}`
                : "Pending"}
            </span>
          </div>
        )}

        {/* Expired notice */}
        {expired && (
          <div className="rounded-lg bg-destructive/[0.08] border border-destructive/20 px-3 py-2 flex items-center gap-2 mb-3">
            <AlertCircle size={13} className="text-destructive shrink-0" />
            <span className="text-xs text-destructive">
              Overdue by {Math.abs(daysLeft(assignment.dueDate!.toString()))}d
            </span>
          </div>
        )}

        {/* Time remaining */}
        {!completed && !expired && assignment.dueDate && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-3">
            <Clock size={12} />
            {urgent
              ? <span className="text-warning font-medium">{Math.round(hoursLeft(assignment.dueDate.toString()))}h left</span>
              : <span>{daysLeft(assignment.dueDate.toString())}d remaining</span>}
          </div>
        )}
      </div>

      {/* Footer CTA */}
      <div
        className="border-t border-border px-4 py-2.5 flex items-center justify-between transition-colors group-hover:bg-muted/40"
      >
        <span className="text-xs font-medium" style={{ color: borderColor }}>{buttonLabel}</span>
        <ButtonIcon size={13} style={{ color: borderColor }} />
      </div>
    </motion.div>
  );
};

// ── Quiz card ─────────────────────────────────────────────────────────────────
const QuizCard = ({
  quiz,
  status,
  classroomId,
  onNavigate,
}: {
  quiz: QuizListItem;
  status: string | null;
  classroomId: string;
  onNavigate: (path: string) => void;
}) => {
  const path = `/student/classrooms/${classroomId}/quizes/${quiz.quizId}/take`;
  const done = status === "submitted" || status === "graded";
  const inProgress = status === "in_progress";

  return (
    <div className="bg-card border border-primary/20 rounded-xl overflow-hidden hover:border-primary/40 hover:shadow-md transition-all duration-200"
      style={{ borderLeftWidth: 3, borderLeftColor: "#8b5cf6" }}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <Zap size={14} className="text-violet-500 shrink-0" />
            <h3 className="font-medium text-sm">{quiz.title}</h3>
          </div>
          {done && <Badge variant="success" className="text-[11px]">Done</Badge>}
          {inProgress && <Badge variant="warning" className="text-[11px]">In Progress</Badge>}
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground mb-3">
          <span><span className="font-semibold text-foreground">{quiz.problemCount}</span> problems</span>
          {quiz.time_limit_minutes && (
            <span className="flex items-center gap-1"><Timer size={11} />{quiz.time_limit_minutes} min</span>
          )}
          {quiz.endDate && <span>Closes {fmtDate(quiz.endDate)}</span>}
        </div>
      </div>
      <div className="border-t border-border px-4 py-2.5">
        <button
          onClick={() => onNavigate(path)}
          className={cn(
            "text-xs font-medium transition-colors",
            done ? "text-success" : inProgress ? "text-warning" : "text-violet-500"
          )}
        >
          {done ? "View Results" : inProgress ? "Resume Quiz" : "Start Quiz →"}
        </button>
      </div>
    </div>
  );
};

// ── Main component ────────────────────────────────────────────────────────────
const StudentClassroom: React.FC = () => {
  const { classroomId } = useParams<{ classroomId: string }>();
  const navigate = useNavigate();

  const [classroom, setClassroom] = useState<Classroom | null>(null);
  const [loading, setLoading] = useState(true);
  const [quizzes, setQuizzes] = useState<QuizListItem[]>([]);
  const [quizSessions, setQuizSessions] = useState<Record<number, string | null>>({});
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    if (!classroomId) return;
    (async () => {
      setLoading(true);
      try {
        const data = await getClassroomById(parseInt(classroomId, 10));
        setClassroom(data);
        if (QUIZZES_ENABLED) try {
          const now = new Date();
          const qData = await getQuizzesByClassroom(parseInt(classroomId, 10));
          const active = qData.filter((q: QuizListItem) => {
            if (!q.isPublished) return false;
            if (q.startDate && now < new Date(q.startDate)) return false;
            if (q.endDate && now > new Date(q.endDate)) return false;
            return true;
          });
          setQuizzes(active);
          const entries = await Promise.all(
            active.map(async (q: QuizListItem) => {
              try {
                const s = await getMySession(q.quizId);
                return [q.quizId, s?.status ?? null] as [number, string | null];
              } catch { return [q.quizId, null] as [number, string | null]; }
            })
          );
          setQuizSessions(Object.fromEntries(entries));
        } catch { /* quizzes optional */ }
      } catch {
        toast.error("Failed to load classroom");
      } finally {
        setLoading(false);
      }
    })();
  }, [classroomId]);

  useEffect(() => {
    if (!loading && !classroom) navigate("/student/dashboard");
  }, [loading, classroom, navigate]);

  const filtered = useMemo(() => {
    const all = classroom?.assignments ?? [];
    if (filter === "completed") return all.filter(assignmentCompleted);
    if (filter === "pending") return all.filter(a => !assignmentCompleted(a));
    return all;
  }, [classroom, filter]);

  if (loading) {
    return (
      <div className="flex-1 flex flex-col">
        <div className="max-w-6xl mx-auto w-full px-6 py-6 space-y-6">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-40 w-full" />
          <div className="grid grid-cols-3 gap-4">
            {[0,1,2].map(i => <Skeleton key={i} className="h-20" />)}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0,1,2,3].map(i => <Skeleton key={i} className="h-44" />)}
          </div>
        </div>
      </div>
    );
  }

  if (!classroom) return null;

  const accent = getAccent(classroom.id);
  const totalAssignments = classroom.assignments.length;
  const completed = classroom.completedAssignments ?? 0;
  const completionPct = totalAssignments > 0 ? Math.round((completed / totalAssignments) * 100) : 0;
  const pending = totalAssignments - completed;

  const FILTERS: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: totalAssignments },
    { id: "pending", label: "Pending", count: pending },
    { id: "completed", label: "Completed", count: completed },
  ];

  return (
    <div className="flex-1 flex flex-col">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="border-b border-border bg-gradient-to-br from-background via-background to-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-8">
          <button
            onClick={() => navigate("/student/dashboard")}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
          >
            <ArrowLeft size={15} />
            Back to Dashboard
          </button>

          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center text-lg font-bold shrink-0"
                style={{ backgroundColor: accent + "20", color: accent }}>
                {classroom.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <h1 className="text-2xl font-bold">{classroom.name}</h1>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Instructor: {classroom.instructor ?? "—"}
                </p>
              </div>
            </div>
            {classroom.code && (
              <button
                onClick={() => { navigator.clipboard.writeText(classroom.code!); toast.success("Code copied"); }}
                className="self-start flex items-center gap-2 text-xs font-mono px-3 py-1.5 rounded-lg border border-border hover:bg-muted transition-colors"
              >
                <span className="text-muted-foreground">Code:</span>
                <span style={{ color: accent }}>{classroom.code}</span>
              </button>
            )}
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
            {[
              { icon: BookOpen, label: "Assignments", value: totalAssignments, color: accent, bg: accent + "18" },
              { icon: CheckCircle, label: "Completed", value: completed, color: "hsl(var(--success))", bg: "hsl(var(--success) / 0.15)" },
              { icon: AlertCircle, label: "Pending", value: pending, color: "hsl(var(--warning))", bg: "hsl(var(--warning) / 0.15)" },
              { icon: GraduationCap, label: "Completion", value: `${completionPct}%`, color: "#8b5cf6", bg: "#8b5cf618" },
            ].map(({ icon: Icon, label, value, color, bg }) => (
              <div key={label} className="bg-card border border-border rounded-xl p-3 flex items-center gap-3">
                <div className="rounded-lg p-2 shrink-0" style={{ backgroundColor: bg }}>
                  <Icon size={15} style={{ color }} />
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">{label}</p>
                  <p className="text-lg font-bold leading-tight">{value}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Progress bar */}
          <div>
            <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
              <span>Overall progress</span>
              <span style={{ color: accent }}>{completionPct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-muted overflow-hidden">
              <div className="h-full rounded-full transition-all duration-700"
                style={{ width: `${completionPct}%`, backgroundColor: accent }} />
            </div>
          </div>
        </div>
      </div>

      {/* ── Main content ────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto w-full px-6 py-8 space-y-10">

        {/* Quizzes */}
        {quizzes.length > 0 && (
          <section>
            <div className="flex items-center gap-2 mb-4">
              <Zap size={16} className="text-violet-500" />
              <h2 className="font-semibold text-lg">Active Quizzes</h2>
              <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{quizzes.length}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {quizzes.map(q => (
                <QuizCard
                  key={q.quizId}
                  quiz={q}
                  status={quizSessions[q.quizId] ?? null}
                  classroomId={classroomId!}
                  onNavigate={navigate}
                />
              ))}
            </div>
          </section>
        )}

        {/* Assignments */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
            <div className="flex items-center gap-2">
              <BookOpen size={16} className="text-muted-foreground" />
              <h2 className="font-semibold text-lg">Assignments</h2>
            </div>

            {/* Filter pills */}
            <div className="flex items-center gap-1 bg-muted/60 rounded-lg p-1 border border-border self-start">
              {FILTERS.map(f => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                    filter === f.id
                      ? "bg-background shadow-sm text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {f.label}
                  <span className={cn(
                    "text-[10px] px-1.5 py-0.5 rounded-full",
                    filter === f.id ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                  )}>
                    {f.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="text-center py-16 border border-dashed border-border rounded-xl bg-muted/10">
              <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
                <BookOpen size={20} className="text-muted-foreground" />
              </div>
              <p className="font-medium mb-1">No assignments</p>
              <p className="text-sm text-muted-foreground">
                {filter === "completed" ? "You haven't completed any assignments yet."
                  : filter === "pending" ? "No pending assignments — great work!"
                  : "No assignments have been posted yet."}
              </p>
            </div>
          ) : (
            <motion.div
              initial="hidden"
              animate="show"
              variants={{ show: { transition: { staggerChildren: 0.05 } } }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
            >
              {filtered.map((a, i) => (
                <motion.div
                  key={a.assignmentId}
                  variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.28 } } }}
                >
                  <AssignmentCard
                    assignment={a}
                    accent={accent}
                    onClick={() => navigate(`/student/classrooms/${classroomId}/assignments/${a.assignmentId}/view`)}
                  />
                </motion.div>
              ))}
            </motion.div>
          )}
        </section>
      </div>
    </div>
  );
};

export default StudentClassroom;
