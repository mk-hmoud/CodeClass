import { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import BackButton from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Clock, Check, Calendar, Tag, Code,
  GraduationCap, RotateCcw, AlertCircle, ChevronRight, Zap,
} from "lucide-react";
import { motion } from "framer-motion";
import LoadError from "@/components/LoadError";
import Skeleton from "@/components/Skeleton";
import { useAssignment, useMyProgress, useRemainingAttempts } from "@/hooks/queries";
import { colorFor, tint } from "@/lib/colors";
import { formatDateTime } from "@/lib/dates";
import { LANGUAGE_LABELS } from "@/lib/assignmentUtils";
import { problemStatus } from "@/components/student/ProblemRail";
import { formatScore, scoreColor, summarize } from "@/lib/scores";
import { cn } from "@/lib/utils";
import Markdown from "@/components/Markdown";
import { usePageTitle } from "@/hooks/usePageTitle";

const splitList = (value?: string, delimiter = ";") =>
  value ? value.split(delimiter).map(s => s.trim()).filter(Boolean) : [];

const StudentAssignment = ({ preview = false }: { preview?: boolean } = {}) => {
  const { classroomId, assignmentId: assignmentParam } = useParams();
  const assignmentId = Number(assignmentParam);
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("description");
  const { data, error, refetch } = useAssignment(assignmentId, preview);
  const assignment = data?.assignment;
  usePageTitle(assignment?.title);
  // An instructor who previews has no attempts and no progress.
  const remainingAttempts = useRemainingAttempts(assignmentId, !preview).data ?? null;
  const progress = useMyProgress(assignmentId, !preview).data;
  const progressById = useMemo(() => new Map(progress?.map((p) => [p.problemId, p])), [progress]);

  const backPath = preview
    ? `/instructor/classrooms/${classroomId}/assignments/${assignmentId}/view`
    : `/student/classrooms/${classroomId}/view`;
  const backLabel = preview ? "Back to assignment" : "Back to class";

  if (!assignment && error) {
    return (
      <div className="max-w-6xl mx-auto w-full px-6 py-8 space-y-6">
        <BackButton onClick={() => navigate(backPath)}>{backLabel}</BackButton>
        <LoadError what="this assignment" error={error} onRetry={refetch} />
      </div>
    );
  }

  if (!assignment) {
    return (
      <div className="flex-1 flex flex-col">
        <div className="max-w-6xl mx-auto w-full px-6 py-6 space-y-6">
          <Skeleton className="h-8 w-40" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Skeleton className="h-80" />
            <div className="md:col-span-2"><Skeleton className="h-80" /></div>
          </div>
        </div>
      </div>
    );
  }

  const dueTs = assignment.dueDate ? new Date(assignment.dueDate).getTime() : null;
  const now = Date.now();
  const msLeft = dueTs ? dueTs - now : null;
  const expired = msLeft !== null && msLeft <= 0;
  const hoursLeft = msLeft ? msLeft / 3_600_000 : null;

  const timeLabel = expired ? "Past due"
    : hoursLeft !== null && hoursLeft < 1 ? `${Math.ceil(hoursLeft * 60)}m left`
    : hoursLeft !== null && hoursLeft < 24 ? `${Math.ceil(hoursLeft)}h left`
    : msLeft !== null ? `${Math.ceil(msLeft / 86_400_000)}d left`
    : null;

  const p = assignment.problem;
  const tagList = splitList(p?.tags, ",");
  const prereqList = splitList(p?.prerequisites);
  const outcomeList = splitList(p?.learning_outcomes);
  const accent = colorFor(Number(classroomId));

  const problems = assignment.problems ?? [];
  const isMulti = problems.length > 1;
  const maxPoints = isMulti ? problems.reduce((sum, ap) => sum + (ap.points || 0), 0) : assignment.points ?? 0;
  const my = summarize(problems, progress ?? []);
  const canImprove = my.score !== null && my.score < maxPoints && my.canRetry && !expired;
  const startLabel = my.allSubmitted ? (isMulti ? "Open my solutions" : "Open my solution")
    : !isMulti ? "Start coding"
    : my.next === 0 && my.submitted === 0 ? "Start with problem 1"
    : `Continue with problem ${my.next + 1}`;
  // Open the editor on a specific problem. Omit for the primary.
  const openProblem = (pid?: number) => {
    const base = preview
      ? `/instructor/classrooms/${classroomId}/assignments/${assignmentId}/preview/solve`
      : `/student/classrooms/${classroomId}/assignments/${assignmentId}/solve`;
    navigate(`${base}${pid != null ? `?problem=${pid}` : ""}`);
  };

  return (
    <div className="flex-1 flex flex-col">
      {preview && (
        <div className="bg-warning/15 border-b border-warning/40 text-warning">
          <div className="max-w-6xl mx-auto px-6 py-2.5 flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2">
              <AlertCircle size={15} />
              <span className="text-foreground"><span className="font-semibold">Preview</span> — this is exactly what a student sees. Nothing is recorded.</span>
            </span>
            <button
              onClick={() => navigate(`/instructor/classrooms/${classroomId}/assignments/${assignmentId}/view`)}
              className="font-medium text-foreground underline underline-offset-2 shrink-0"
            >
              Exit preview
            </button>
          </div>
        </div>
      )}
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="border-b border-border bg-gradient-to-br from-background via-background to-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-6">
          <BackButton onClick={() => navigate(backPath)} className="mb-5">{backLabel}</BackButton>

          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h1 className="text-2xl font-bold">{assignment.title}</h1>
                {assignment.labsOnly && <Badge variant="outline" className="text-xs">Labs only</Badge>}
              </div>
              <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Zap size={13} /><span className="font-semibold text-foreground">{assignment.points}</span> pts
                </span>
                {assignment.dueDate && (
                  <span className="flex items-center gap-1.5">
                    <Clock size={13} />Due {formatDateTime(assignment.dueDate)}
                  </span>
                )}
                {my.submitted > 0 && (
                  <span className="flex items-center gap-1.5 text-foreground">
                    <Check size={13} />
                    {!my.allSubmitted ? `${my.submitted} of ${problems.length} problems submitted`
                      : my.score === null ? "Submitted, waiting for grade"
                      : `Submitted, ${formatScore(my.score)}/${maxPoints}`}
                  </span>
                )}
              </div>
            </div>

            <Button
              onClick={() => openProblem(isMulti ? problems[my.next].problem.problemId : undefined)}
              className="gap-2 shrink-0"
            >
              {startLabel}
              <ChevronRight size={15} />
            </Button>
          </div>
        </div>
      </div>

      {/* ── Body ───────────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto w-full px-6 py-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

          {/* ── Sidebar ──────────────────────────────────────────────── */}
          <motion.aside
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35 }}
            className="space-y-4 order-2 md:order-1"
          >
            {/* Status card */}
            <div className="bg-card border border-border rounded-xl p-4 space-y-3">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</h2>

              {my.allSubmitted ? (
                <div className="flex items-start gap-2">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Check size={15} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">Submitted</p>
                    {my.score === null ? (
                      <p className="text-xs text-muted-foreground">Waiting for grade</p>
                    ) : (
                      <p className="text-xs">
                        <span className={cn("font-semibold", scoreColor(my.score, maxPoints))}>{formatScore(my.score)}/{maxPoints}</span>
                        <span className="text-muted-foreground"> pts{my.allGraded ? "" : " so far"}</span>
                      </p>
                    )}
                    {canImprove && <p className="text-xs text-muted-foreground mt-1">You can still improve this. Your last submission counts.</p>}
                  </div>
                </div>
              ) : expired ? (
                <div className="flex items-center gap-2 text-destructive">
                  <div className="w-8 h-8 rounded-lg bg-destructive/15 flex items-center justify-center">
                    <AlertCircle size={15} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">Past due</p>
                    <p className="text-xs text-muted-foreground">You can still submit, but it is late.</p>
                  </div>
                </div>
              ) : timeLabel ? (
                <div className="flex items-center gap-2" style={{ color: hoursLeft && hoursLeft < 24 ? "hsl(var(--warning))" : accent }}>
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: hoursLeft && hoursLeft < 24 ? "hsl(var(--warning) / 0.15)" : tint(accent) }}>
                    <Clock size={15} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{timeLabel}</p>
                    <p className="text-xs text-muted-foreground">Until deadline</p>
                  </div>
                </div>
              ) : null}

              {remainingAttempts !== null && assignment.max_submissions != null && (
                <div className="flex items-center gap-2 pt-2 border-t border-border text-muted-foreground">
                  <RotateCcw size={13} />
                  <span className="text-xs">
                    <span className="font-semibold text-foreground">{remainingAttempts}</span>/{assignment.max_submissions} attempts left
                  </span>
                </div>
              )}
            </div>

            {/* Details card */}
            <div className="bg-card border border-border rounded-xl p-4 space-y-3">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Details</h2>

              {assignment.publishDate && (
                <div className="flex items-start gap-2.5 text-xs text-muted-foreground">
                  <Calendar size={13} className="mt-0.5 shrink-0" />
                  <div><p className="text-muted-foreground">Published</p><p className="text-foreground">{formatDateTime(assignment.publishDate.toString())}</p></div>
                </div>
              )}

              {assignment.dueDate && (
                <div className="flex items-start gap-2.5 text-xs text-muted-foreground">
                  <Clock size={13} className="mt-0.5 shrink-0" />
                  <div><p className="text-muted-foreground">Due date</p><p className="text-foreground">{formatDateTime(assignment.dueDate)}</p></div>
                </div>
              )}

              {!isMulti && tagList.length > 0 && (
                <div className="flex items-start gap-2.5 text-xs">
                  <Tag size={13} className="mt-0.5 shrink-0 text-muted-foreground" />
                  <div>
                    <p className="text-muted-foreground mb-1.5">Tags</p>
                    <div className="flex flex-wrap gap-1">
                      {tagList.map((tag, i) => (
                        <Badge key={i} variant="outline" className="text-xs border-info/30 text-info bg-info/10">{tag}</Badge>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {!isMulti && !!assignment.languages?.length && (
                <div className="flex items-start gap-2.5 text-xs">
                  <Code size={13} className="mt-0.5 shrink-0 text-muted-foreground" />
                  <div>
                    <p className="text-muted-foreground mb-1.5">Languages</p>
                    <div className="flex flex-wrap gap-1">
                      {assignment.languages.map((al, i) => {
                        const raw = al.language.name.toLowerCase();
                        const label = LANGUAGE_LABELS[raw] ?? al.language.name;
                        return (
                          <Badge key={i} variant="outline" className="text-xs border-success/30 text-success bg-success/10">
                            {label}
                          </Badge>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.aside>

          {/* ── Main panel ───────────────────────────────────────────── */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.05 }}
            className="md:col-span-2 space-y-6 order-1 md:order-2"
          >
            {isMulti && (
              <>
                {/* Assignment-level description (per-problem descriptions live in
                    the editor). */}
                <div className="bg-card border border-border rounded-xl p-6">
                  <h2 className="font-semibold text-lg mb-2">About this assignment</h2>
                  <Markdown>{assignment.description}</Markdown>
                </div>

                {/* Problems as a syllabus / module list. */}
                <div className="bg-card border border-border rounded-xl overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-3 border-b border-border">
                    <h2 className="text-sm font-semibold">
                      Problems <span className="text-muted-foreground font-normal">({problems.length})</span>
                    </h2>
                    <span className="text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">{my.submitted}</span> of {problems.length} submitted · {maxPoints} pts total
                    </span>
                  </div>
                  <ul className="divide-y divide-border">
                    {problems.map((ap, i) => {
                      const prog = progressById.get(ap.problem.problemId);
                      const status = problemStatus(prog);
                      const done = status === "done";
                      return (
                        <li key={ap.problem.problemId}>
                          <button
                            onClick={() => openProblem(ap.problem.problemId)}
                            className="group w-full flex items-center gap-4 px-5 py-4 hover:bg-muted/50 transition-colors text-left"
                          >
                            <span
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-sm font-semibold shrink-0"
                              style={
                                done
                                  ? { backgroundColor: "hsl(var(--success) / 0.15)", color: "hsl(var(--success))" }
                                  : { backgroundColor: tint(accent), color: accent }
                              }
                            >
                              {done ? <Check size={16} /> : i + 1}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium truncate">{ap.problem.title}</div>
                              <div className="text-xs text-muted-foreground mt-0.5">
                                {status === "not_started"
                                  ? "Not started"
                                  : prog?.score != null
                                  ? `${formatScore(prog.score)} / ${ap.points} pts`
                                  : done
                                  ? "Solved"
                                  : prog && prog.totalTests
                                  ? `${prog.passedTests ?? 0}/${prog.totalTests} tests passed`
                                  : "Attempted"}
                                {prog && prog.remainingAttempts != null && status !== "not_started" && (
                                  <span className="ml-1.5">· {prog.remainingAttempts} attempt{prog.remainingAttempts === 1 ? "" : "s"} left</span>
                                )}
                              </div>
                            </div>
                            <span className="flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                              <Zap size={12} /><span className="font-semibold text-foreground">{ap.points}</span> pts
                            </span>
                            <ChevronRight size={16} className="text-muted-foreground shrink-0 group-hover:text-foreground transition-colors" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </>
            )}

            {!isMulti && (
            <div className="bg-card border border-border rounded-xl overflow-hidden h-full min-h-[480px] flex flex-col">
              <Tabs value={activeTab} onValueChange={setActiveTab} className="flex flex-col flex-1">
                <div className="border-b border-border px-4 pt-3">
                  <TabsList className="bg-transparent gap-1 p-0 h-auto">
                    {[
                      { id: "description", label: "Problem" },
                      { id: "prerequisites", label: "Prerequisites" },
                      { id: "learning", label: "Outcomes" },
                    ].map(tab => (
                      <TabsTrigger
                        key={tab.id}
                        value={tab.id}
                        className="rounded-none border-b-2 border-transparent pb-3 pt-1 px-3 text-sm data-[state=active]:border-primary data-[state=active]:text-foreground data-[state=active]:shadow-none bg-transparent"
                      >
                        {tab.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </div>

                <TabsContent value="description" className="flex-1 p-6 mt-0 overflow-y-auto">
                  <h2 className="font-semibold text-lg mb-1">{p?.title ?? assignment.title}</h2>
                  <div className="mt-3">
                    <Markdown>{assignment.description}</Markdown>
                  </div>
                </TabsContent>

                <TabsContent value="prerequisites" className="flex-1 p-6 mt-0 overflow-y-auto">
                  <h2 className="font-semibold text-lg mb-4">Prerequisites</h2>
                  {prereqList.length > 0 ? (
                    <ul className="space-y-2.5">
                      {prereqList.map((item, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-sm">
                          <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 shrink-0" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground italic text-sm">No prerequisites for this assignment.</p>
                  )}
                </TabsContent>

                <TabsContent value="learning" className="flex-1 p-6 mt-0 overflow-y-auto">
                  <h2 className="font-semibold text-lg mb-4">Learning Outcomes</h2>
                  {outcomeList.length > 0 ? (
                    <ul className="space-y-3">
                      {outcomeList.map((item, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-sm">
                          <div className="w-5 h-5 rounded-full bg-primary/15 flex items-center justify-center shrink-0 mt-0.5">
                            <GraduationCap size={11} className="text-primary" />
                          </div>
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground italic text-sm">No learning outcomes specified.</p>
                  )}
                </TabsContent>
              </Tabs>
            </div>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export default StudentAssignment;
