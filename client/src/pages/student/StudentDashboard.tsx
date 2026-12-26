import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  BookOpen, Clock, AlertTriangle, GraduationCap, ChevronRight,
  FileCode, Plus, CheckCircle, Code2, Layers,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Classroom } from "@/types/Classroom";
import { joinClassroom } from "@/services/ClassroomService";
import { keys, useClassrooms, useReload, useUpcomingDeadlines } from "@/hooks/queries";
import { colorFor, tint } from "@/lib/colors";
import { greeting, hoursUntil, timeAgo } from "@/lib/dates";
import { CodeDraft, getAllCodeDrafts } from "@/utils/CodeDraftManager";
import { apiErrorMessage } from "@/lib/apiError";
import LoadError from "@/components/LoadError";
import { getCurrentUser } from "@/services/AuthService";
import { LANGUAGE_LABELS } from "@/lib/assignmentUtils";
import { usePageTitle } from "@/hooks/usePageTitle";

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.05, duration: 0.35 } }),
};

const draftPath = (draft: CodeDraft) =>
  `/student/classrooms/${draft.classroomId}/assignments/${draft.assignmentId}/solve${draft.problemId != null ? `?problem=${draft.problemId}` : ""}`;

// ── Stat card ─────────────────────────────────────────────────────────────────
const StatCard = ({ icon: Icon, label, value, color, custom }: { icon: LucideIcon; label: string; value: number; color: string; custom: number }) => (
  <motion.div variants={fadeUp} custom={custom}
    className="bg-card border border-border rounded-xl p-4 flex items-center gap-4">
    <div className="rounded-lg p-2.5 shrink-0" style={{ backgroundColor: tint(color) }}>
      <Icon size={20} style={{ color }} />
    </div>
    <div>
      <p className="text-xs text-muted-foreground font-medium">{label}</p>
      <p className="text-2xl font-bold tracking-tight">{value}</p>
    </div>
  </motion.div>
);

// ── Classroom card ────────────────────────────────────────────────────────────
const ClassroomCard = ({ classroom, index }: { classroom: Classroom; index: number }) => {
  const accent = colorFor(classroom.id);
  const pending = Number(classroom.uncompletedAssignments ?? 0);
  const completion = classroom.completion ?? 0;

  return (
    <motion.div variants={fadeUp} custom={index}
      whileHover={{ y: -2, boxShadow: "0 4px 12px hsl(var(--foreground) / 0.08)", transition: { type: "tween", duration: 0.15 } }}
      className="group relative bg-card border border-border rounded-xl overflow-hidden"
      style={{ borderLeftWidth: 4, borderLeftColor: accent }}
    >
      <div className="p-5">
        {/* Header */}
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center text-sm font-bold shrink-0"
              style={{ backgroundColor: tint(accent), color: accent }}>
              {classroom.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <h3 className="font-semibold text-sm leading-tight line-clamp-2 break-words">
                {/* The link covers the whole card. */}
                <Link to={`/student/classrooms/${classroom.id}/view`} state={classroom.totalAssignments} className="after:absolute after:inset-0 hover:text-primary">
                  {classroom.name}
                </Link>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {classroom.instructor ?? "Instructor"}
              </p>
            </div>
          </div>
          {pending > 0 && (
            <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full"
              style={{ backgroundColor: tint("hsl(var(--warning))"), color: "hsl(var(--warning))" }}>
              {pending} to do
            </span>
          )}
        </div>

        {/* Progress */}
        <div className="mb-3">
          <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
            <span>Progress</span>
            <span className="font-medium text-foreground">{completion}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
            <div className="h-full rounded-full bg-primary transition-all duration-500"
              style={{ width: `${completion}%` }} />
          </div>
        </div>

        {/* Stats */}
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <BookOpen size={12} /> {classroom.totalAssignments ?? 0} assignments
          </span>
        </div>
      </div>

      {/* Footer */}
      <div className="px-5 py-3 border-t border-border bg-muted/20 flex items-center justify-between">
        <span className="text-xs font-medium text-primary">Open class</span>
        <ChevronRight size={14} className="text-primary group-hover:translate-x-0.5 transition-transform" />
      </div>
    </motion.div>
  );
};

// ── Main component ────────────────────────────────────────────────────────────
const StudentDashboard = () => {
  usePageTitle("Dashboard");
  const { user } = getCurrentUser();
  const displayName = user?.first_name || user?.name?.split(' ')[0] || "there";

  const classroomsQuery = useClassrooms();
  const deadlinesQuery = useUpcomingDeadlines(48);
  const classrooms = classroomsQuery.data ?? [];
  const deadlines = deadlinesQuery.data ?? [];
  const reload = useReload();
  const load = () => void reload(keys.classrooms, keys.deadlines);
  const [drafts] = useState<CodeDraft[]>(getAllCodeDrafts);
  const [classCode, setClassCode] = useState("");
  const [joinOpen, setJoinOpen] = useState(false);
  const [joining, setJoining] = useState(false);

  // What to go on with: the latest draft, else whatever is due first.
  const latest = drafts.reduce<CodeDraft | null>((a, b) => (!a || new Date(b.lastSaved) > new Date(a.lastSaved) ? b : a), null);
  const next = latest ? { path: draftPath(latest), label: `Continue ${latest.assignmentTitle}` }
    : deadlines[0] ? { path: `/student/classrooms/${deadlines[0].classroomId}/assignments/${deadlines[0].id}/view`, label: `Open ${deadlines[0].title}` }
    : null;

  const totalPending = classrooms.reduce((s, c) => s + Number(c.uncompletedAssignments ?? 0), 0);

  const handleJoin = async () => {
    if (!classCode.trim()) { toast.error("Please enter a class code"); return; }
    setJoining(true);
    try {
      await joinClassroom(classCode.trim());
      load();
      setClassCode(""); setJoinOpen(false);
      toast.success("You joined the class");
    } catch (e) {
      toast.error(apiErrorMessage(e, "Failed to join the class"));
    } finally { setJoining(false); }
  };

  const urgencyColor = (due: string) => {
    const h = hoursUntil(due);
    if (h < 0) return { bg: "bg-destructive/10", text: "text-destructive", label: "Past due" };
    if (h < 6) return { bg: "bg-destructive/10", text: "text-destructive", label: `${Math.round(h)}h left` };
    if (h < 24) return { bg: "bg-warning/10", text: "text-warning", label: `${Math.round(h)}h left` };
    return { bg: "bg-info/10", text: "text-info", label: `${Math.ceil(h / 24)}d left` };
  };

  return (
    <div className="flex-1 p-6 min-h-0">
      <div className="max-w-6xl mx-auto space-y-8">

        {/* ── Hero ─────────────────────────────────────────────────────── */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
          className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/8 via-primary/4 to-transparent p-8">
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-primary mb-1">{greeting()} 👋</p>
              <h1 className="text-3xl font-bold tracking-tight mb-2">{displayName}</h1>
              <p className="text-muted-foreground text-sm">
                {!classroomsQuery.data ? null : totalPending > 0
                  ? <>You have <span className="font-semibold text-foreground">{totalPending}</span> assignment{totalPending !== 1 ? "s" : ""} to do across <span className="font-semibold text-foreground">{classrooms.length}</span> class{classrooms.length !== 1 ? "es" : ""}.</>
                  : <>All caught up! Enrolled in <span className="font-semibold text-foreground">{classrooms.length}</span> class{classrooms.length !== 1 ? "es" : ""}.</>
                }
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
            {next && (
              <Button asChild className="gap-2 max-w-full">
                <Link to={next.path}>
                  <span className="truncate">{next.label}</span>
                  <ChevronRight size={16} className="shrink-0" />
                </Link>
              </Button>
            )}
            <Dialog open={joinOpen} onOpenChange={setJoinOpen}>
              <DialogTrigger asChild>
                <Button variant={classrooms.length > 0 ? "outline" : "default"} className="gap-2 shrink-0">
                  <Plus size={16} /> Join class
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Join a class</DialogTitle></DialogHeader>
                <div className="py-4 space-y-2">
                  <Label htmlFor="code">Class Code</Label>
                  <Input id="code" value={classCode} onChange={(e) => setClassCode(e.target.value)}
                    placeholder="e.g. ABC123" className="font-mono"
                    onKeyDown={(e) => e.key === "Enter" && handleJoin()} />
                  <p className="text-xs text-muted-foreground">Ask your instructor for the class code.</p>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setJoinOpen(false)}>Cancel</Button>
                  <Button onClick={handleJoin} disabled={joining}>
                    {joining ? "Joining…" : "Join"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            </div>
          </div>
          <GraduationCap size={180} className="absolute -right-8 -bottom-8 opacity-[0.04] pointer-events-none" />
        </motion.div>

        {/* ── Stats row ────────────────────────────────────────────────── */}
        <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={Layers} label="Classes" value={classrooms.length} color="hsl(var(--primary))" custom={0} />
          <StatCard icon={AlertTriangle} label="To do" value={totalPending} color="hsl(var(--warning))" custom={1} />
          <StatCard icon={Clock} label="Due in 48 hours" value={deadlines.length} color="hsl(var(--destructive))" custom={2} />
          <StatCard icon={FileCode} label="Saved drafts" value={drafts.length} color="hsl(var(--info))" custom={3} />
        </motion.div>

        {/* ── Main content grid ─────────────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

          {/* ── Classrooms ─────────────────────────────────────────────── */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-lg">My classes</h2>
              <span className="text-xs text-muted-foreground">{classrooms.length} enrolled</span>
            </div>

            {classroomsQuery.isPending ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-40 rounded-xl bg-muted/40 animate-pulse border border-border" />
                ))}
              </div>
            ) : !classroomsQuery.data ? (
              <LoadError what="your classes" error={classroomsQuery.error} onRetry={load} />
            ) : classrooms.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-16 text-center">
                <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center mb-4">
                  <BookOpen size={24} className="text-muted-foreground" />
                </div>
                <p className="font-medium mb-1">No classes yet</p>
                <p className="text-sm text-muted-foreground mb-4">Join your first class with a code from your instructor.</p>
                <Button onClick={() => setJoinOpen(true)} size="sm" className="gap-2">
                  <Plus size={14} /> Join class
                </Button>
              </div>
            ) : (
              <motion.div initial="hidden" animate="show"
                variants={{ show: { transition: { staggerChildren: 0.06 } } }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {classrooms.map((c, i) => (
                  <ClassroomCard key={c.id} classroom={c} index={i} />
                ))}
              </motion.div>
            )}
          </div>

          {/* ── Right column ───────────────────────────────────────────── */}
          <div className="space-y-6">

            {/* Upcoming deadlines */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-lg">Deadlines</h2>
                <span className="text-xs text-muted-foreground">Next 48h</span>
              </div>
              <div className="space-y-2">
                {deadlinesQuery.isPending ? (
                  <div className="h-24 rounded-xl bg-muted/40 animate-pulse border border-border" />
                ) : !deadlinesQuery.data ? (
                  <LoadError what="your deadlines" error={deadlinesQuery.error} onRetry={load} />
                ) : deadlines.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center">
                    <CheckCircle size={24} className="mx-auto mb-2 text-success opacity-60" />
                    <p className="text-sm text-muted-foreground">No upcoming deadlines</p>
                  </div>
                ) : (
                  deadlines.map((d, i) => {
                    const u = urgencyColor(d.dueDate);
                    return (
                      <motion.div key={d.id} variants={fadeUp} custom={i}
                        className="relative flex items-start gap-3 p-3 rounded-xl border border-border bg-card hover:border-primary/40 hover:shadow-sm transition-all">
                        <div className={cn("mt-0.5 w-7 h-7 rounded-md flex items-center justify-center shrink-0", u.bg)}>
                          <Clock size={13} className={u.text} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">
                            <Link to={`/student/classrooms/${d.classroomId}/assignments/${d.id}/view`} className="after:absolute after:inset-0">{d.title}</Link>
                          </p>
                          <p className="text-xs text-muted-foreground truncate">{d.course}</p>
                        </div>
                        <span className={cn("shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full", u.bg, u.text)}>
                          {u.label}
                        </span>
                      </motion.div>
                    );
                  })
                )}
              </div>
            </div>

            <Separator />

            {/* Saved drafts */}
            {drafts.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-semibold text-lg">Continue Working</h2>
                  <span className="text-xs text-muted-foreground">{drafts.length} draft{drafts.length !== 1 ? "s" : ""}</span>
                </div>
                <div className="space-y-2">
                  {drafts.map((draft, i) => (
                    // A multi-problem assignment can have one draft per problem, so key by
                    // both; resume reopens the exact problem via ?problem= (as the
                    // assignment view does) rather than always landing on the first one.
                    <motion.div key={`${draft.assignmentId}-${draft.problemId ?? "primary"}`} variants={fadeUp} custom={i}
                      className="group relative flex items-center gap-3 p-3 rounded-xl border border-border bg-card hover:border-primary/40 hover:shadow-sm transition-all">
                      <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                        <Code2 size={15} className="text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          <Link to={draftPath(draft)} className="after:absolute after:inset-0">{draft.assignmentTitle}</Link>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {LANGUAGE_LABELS[draft.language] ?? draft.language} · {timeAgo(draft.lastSaved)}
                        </p>
                      </div>
                      <ChevronRight size={14} className="text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentDashboard;
