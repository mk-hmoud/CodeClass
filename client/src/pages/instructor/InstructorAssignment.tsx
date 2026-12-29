import React, { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import BackButton from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  MoreVertical, Trash2, Clock, Calendar, BookOpen, Zap, ClipboardCheck, Megaphone, Eye, Pencil,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import { FullSubmission, GradedSubmission } from "@/types/Submission";
import { motion } from "framer-motion";
import EditAssignmentDialog from "@/components/instructor/assignment/EditAssignmentDialog";
import DeleteAssignmentDialog from "@/components/instructor/assignment/DeleteAssignmentDialog";
import OverviewTab from "@/components/instructor/assignment/view/OverviewTab";
import ProblemTab from "@/components/instructor/assignment/view/ProblemTab";
import SubmissionsTab from "@/components/instructor/assignment/view/SubmissionsTab";
import ExportTab from "@/components/instructor/assignment/view/ExportTab";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import LoadError from "@/components/LoadError";
import Skeleton from "@/components/Skeleton";
import { useTab } from "@/hooks/useAddress";
import { keys, useAssignment, useReload } from "@/hooks/queries";
import { formatDateTime } from "@/lib/dates";
import { releaseGrades } from "@/services/AssignmentService";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/apiError";
import { usePageTitle } from "@/hooks/usePageTitle";

const TABS = [
  { id: "overview",    label: "Overview" },
  { id: "problem",     label: "Problem" },
  { id: "submissions", label: "Submissions" },
  { id: "export",      label: "Export" },
];

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const whoSeesGrades = (submissions: FullSubmission[]): string => {
  const students = new Set(submissions.map((s) => s.studentId)).size;
  const ungraded = submissions.filter((s) => s.gradingStatus !== "graded").length;
  return [
    `${plural(students, "student")} will see their grades and feedback.`,
    ungraded > 0 && `${plural(ungraded, "submission")} still ${ungraded === 1 ? "waits" : "wait"} for a grade; students will see it as soon as it is saved.`,
    "This cannot be undone.",
  ].filter(Boolean).join(" ");
};

const InstructorAssignment: React.FC = () => {
  const { assignmentId: assignmentParam, classroomId } = useParams<{ assignmentId: string; classroomId: string }>();
  const assignmentId = Number(assignmentParam);
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useTab(TABS.map((t) => t.id));
  const [editing, setEditing] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [askRelease, setAskRelease] = useState(false);
  const [releasingGrades, setReleasingGrades] = useState(false);
  const { data, error, refetch } = useAssignment(assignmentId);
  usePageTitle(data?.assignment.title);
  const reload = useReload();
  const client = useQueryClient();

  // Puts the new grade in the row that is already here: loading every
  // submission again for one grade would be slow.
  const handleGraded = (graded: GradedSubmission) =>
    client.setQueryData<typeof data>(keys.assignmentDetails(assignmentId), (old) => old && {
      ...old,
      submissions: old.submissions && old.submissions.map((s) => (s.submissionId === graded.submissionId ? { ...s, ...graded } : s)),
    });

  const handleBack = () => navigate(`/instructor/classrooms/${classroomId}/view`);

  const handleReleaseGrades = async () => {
    setReleasingGrades(true);
    try {
      await releaseGrades(assignmentId);
      await reload(keys.assignment(assignmentId));
      toast.success("Grades released to students");
      setAskRelease(false);
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to release grades"));
    } finally {
      setReleasingGrades(false);
    }
  };

  if (!data && error) {
    return (
      <div className="max-w-6xl mx-auto w-full px-6 py-8 space-y-6">
        <BackButton onClick={handleBack}>Back to class</BackButton>
        <LoadError what="this assignment" error={error} onRetry={refetch} />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex-1 flex flex-col">
        <div className="max-w-6xl mx-auto w-full px-6 py-8 space-y-6">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-10 w-96" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  const { assignment } = data;
  const submissions = data.submissions ?? [];

  const isExpired = assignment.dueDate && new Date(assignment.dueDate) < new Date();

  return (
    <div className="flex-1 flex flex-col">
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="border-b border-border bg-gradient-to-br from-background via-background to-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-6">
          <BackButton onClick={handleBack} className="mb-5">
            Back to class
          </BackButton>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-3 mb-2">
                  <h1 className="text-2xl font-bold">{assignment.title}</h1>
                  {isExpired && (
                    <Badge variant="outline" className="text-xs text-muted-foreground border-border">Past due</Badge>
                  )}
                  {assignment.labsOnly && <Badge variant="outline" className="text-xs">Labs only</Badge>}
                </div>
                <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <Zap size={13} /><span className="text-foreground font-medium">{assignment.points ?? 0}</span> pts
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Calendar size={13} />Published: {formatDateTime(assignment.publishDate)}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Clock size={13} />Due: {formatDateTime(assignment.dueDate)}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <BookOpen size={13} />{submissions.length} submission{submissions.length !== 1 ? "s" : ""}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 md:shrink-0">
                {assignment.grading_method !== "Manual" &&
                  assignment.grade_release_mode === "manual" &&
                  !assignment.grades_released_at && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => setAskRelease(true)}
                    >
                      <Megaphone size={14} />
                      Release grades
                    </Button>
                  )}
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
                  <Pencil size={14} />Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => window.open(`/instructor/classrooms/${classroomId}/assignments/${assignmentId}/preview`, "_blank")}
                >
                  <Eye size={14} />Preview as student
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => navigate(`/instructor/classrooms/${classroomId}/assignments/${assignmentId}/attendance`)}
                >
                  <ClipboardCheck size={14} />Attendance
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="More actions">
                      <MoreVertical size={15} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setAskDelete(true)}>
                      <Trash2 size={13} className="mr-2" />Delete assignment
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      {/* ── Tabs ───────────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto w-full px-6 py-6">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="bg-muted/50 border border-border p-1 mb-6 flex-wrap h-auto gap-1">
            {TABS.map(tab => (
              <TabsTrigger key={tab.id} value={tab.id}
                className="data-[state=active]:bg-background data-[state=active]:shadow-sm text-sm">
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="overview">
            <OverviewTab assignment={assignment} />
          </TabsContent>

          <TabsContent value="problem">
            <ProblemTab assignment={assignment} />
          </TabsContent>

          <TabsContent value="submissions">
            <SubmissionsTab
              assignment={assignment}
              submissions={submissions}
              onGraded={handleGraded}
            />
          </TabsContent>

          <TabsContent value="export">
            <ExportTab assignment={assignment} count={submissions.length} />
          </TabsContent>
        </Tabs>
      </div>

      <ConfirmDialog
        open={askRelease}
        title="Release grades?"
        description={whoSeesGrades(submissions)}
        confirmLabel={releasingGrades ? "Releasing…" : "Release grades"}
        destructive={false}
        loading={releasingGrades}
        onCancel={() => { if (!releasingGrades) setAskRelease(false); }}
        onConfirm={() => void handleReleaseGrades()}
      />
      <EditAssignmentDialog assignment={assignment} open={editing} onClose={() => setEditing(false)} />
      <DeleteAssignmentDialog
        assignment={askDelete ? assignment : null}
        submissionCount={submissions.length}
        onClose={() => setAskDelete(false)}
        onDeleted={handleBack}
      />
    </div>
  );
};

export default InstructorAssignment;
