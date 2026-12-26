import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import BackButton from "@/components/BackButton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Users, BookOpen, Calendar, Copy, Check } from "lucide-react";
import { motion } from "framer-motion";

import AssignmentsTab from "@/components/instructor/classroom/AssignmentsTab";
import StudentsTab from "@/components/instructor/classroom/StudentsTab";
import QuizzesTab from "@/components/instructor/classroom/QuizzesTab";
import { QUIZZES_ENABLED } from "@/lib/features";
import GroupsTab from "@/components/instructor/classroom/GroupsTab";
import AttendanceTab from "@/components/instructor/classroom/AttendanceTab";

import LoadError from "@/components/LoadError";
import Skeleton from "@/components/Skeleton";
import { useClassroom } from "@/hooks/queries";
import { useTab } from "@/hooks/useAddress";
import { colorFor, tint } from "@/lib/colors";
import { formatDay } from "@/lib/dates";
import { usePageTitle } from "@/hooks/usePageTitle";

const InstructorClassroom = () => {
  const { classroomId: classroomParam } = useParams<{ classroomId: string }>();
  const classroomId = Number(classroomParam);
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useTab(["assignments", ...(QUIZZES_ENABLED ? ["quizzes"] : []), "students", "groups", "attendance"]);
  const { data: classroom, error, refetch } = useClassroom(classroomId);
  usePageTitle(classroom?.name);
  const [copied, setCopied] = useState(false);

  const copyCode = () => {
    if (!classroom?.code) return;
    navigator.clipboard.writeText(classroom.code);
    toast.success("Class code copied");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!classroom && error) {
    return (
      <div className="max-w-6xl mx-auto w-full px-6 py-8 space-y-6">
        <BackButton onClick={() => navigate("/instructor/dashboard")}>Back to Dashboard</BackButton>
        <LoadError what="this class" error={error} onRetry={refetch} />
      </div>
    );
  }

  if (!classroom) {
    return (
      <div className="flex-1 flex flex-col">
        <div className="max-w-6xl mx-auto w-full px-6 py-8 space-y-6">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  const accent = colorFor(classroom.id);

  const TABS = [
    { id: "assignments", label: "Assignments", count: classroom.assignments?.length ?? 0 },
    ...(QUIZZES_ENABLED ? [{ id: "quizzes", label: "Quizzes", count: null }] : []),
    { id: "students", label: "Students", count: classroom.students?.length ?? 0 },
    { id: "groups", label: "Groups", count: null },
    { id: "attendance", label: "Attendance", count: null },
  ];

  return (
    <div className="flex-1 flex flex-col">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="border-b border-border bg-gradient-to-br from-background via-background to-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-8">
          <BackButton onClick={() => navigate("/instructor/dashboard")} className="mb-6">
            Back to Dashboard
          </BackButton>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
          >
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5">
              {/* Left: identity */}
              <div className="flex items-center gap-4">
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-bold shrink-0"
                  style={{ backgroundColor: tint(accent), color: accent }}
                >
                  {classroom.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h1 className="text-2xl font-bold">{classroom.name}</h1>
                  <div className="flex flex-wrap items-center gap-3 mt-1.5 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <Users size={13} />{classroom.students?.length ?? 0} students
                    </span>
                    <span className="flex items-center gap-1.5">
                      <BookOpen size={13} />{classroom.assignments?.length ?? 0} assignments
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Calendar size={13} />Created {formatDay(classroom.created_at)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right: actions */}
              <div className="flex items-center gap-2 shrink-0">
                {classroom.code && (
                  <button
                    onClick={copyCode}
                    className="flex items-center gap-2 px-3 py-1.5 text-sm font-mono rounded-lg border border-border hover:bg-muted transition-colors"
                  >
                    {copied ? <Check size={14} className="text-success" /> : <Copy size={14} className="text-muted-foreground" />}
                    <span>{classroom.code}</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* ── Tabs ────────────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto w-full px-6 py-6">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="bg-muted/50 border border-border p-1 mb-6">
            {TABS.map(tab => (
              <TabsTrigger
                key={tab.id}
                value={tab.id}
                className="data-[state=active]:bg-background data-[state=active]:shadow-sm gap-2"
              >
                {tab.label}
                {tab.count != null && (
                  <span className="text-xs px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground data-[state=active]:bg-primary/15 data-[state=active]:text-primary">
                    {tab.count}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="assignments" className="mt-0">
            <AssignmentsTab classroom={classroom} />
          </TabsContent>

          <TabsContent value="quizzes" className="mt-0">
            <QuizzesTab classroomId={classroomId} />
          </TabsContent>

          <TabsContent value="students" className="mt-0">
            <StudentsTab students={classroom.students ?? []} classroomId={classroomId} />
          </TabsContent>

          <TabsContent value="groups" className="mt-0">
            <GroupsTab classroomId={classroom.id} students={classroom.students ?? []} />
          </TabsContent>

          <TabsContent value="attendance" className="mt-0">
            <AttendanceTab classroomId={classroom.id} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default InstructorClassroom;
