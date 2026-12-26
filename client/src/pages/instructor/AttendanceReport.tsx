import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import BackButton from "@/components/BackButton";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ClipboardCheck } from "lucide-react";
import LoadError from "@/components/LoadError";
import { useAttendanceReport, useLabSessions } from "@/hooks/queries";
import { formatDayTime } from "@/lib/dates";
import { AttendanceReportRow } from "@/types/Attendance";
import { usePageTitle } from "@/hooks/usePageTitle";

const statusBadge = (status: AttendanceReportRow["attendanceStatus"]) => {
  if (status === "present") {
    return <span className="text-xs px-2.5 py-1 rounded-full border text-success border-success/40 bg-success/10">Present</span>;
  }
  if (status === "absent") {
    return <span className="text-xs px-2.5 py-1 rounded-full border text-destructive border-destructive/40 bg-destructive/10">Absent</span>;
  }
  if (status === "excused") {
    return <span className="text-xs px-2.5 py-1 rounded-full border text-warning border-warning/40 bg-warning/10">Excused</span>;
  }
  return <span className="text-xs px-2.5 py-1 rounded-full border text-muted-foreground border-border">No record</span>;
};

const AttendanceReport = () => {
  usePageTitle("Attendance");
  const { classroomId, assignmentId } = useParams<{ classroomId: string; assignmentId: string }>();
  const navigate = useNavigate();
  const [sessionId, setSessionId] = useState<string>("");
  const sessions = useLabSessions(Number(classroomId));
  const report = useAttendanceReport(Number(assignmentId), sessionId ? Number(sessionId) : null);

  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <BackButton onClick={() => navigate(`/instructor/classrooms/${classroomId}/assignments/${assignmentId}/view`)} className="mb-6">
        Back to Assignment
      </BackButton>

      <div className="mb-6">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ClipboardCheck size={22} />
          Attendance Report
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Cross-references this assignment's submissions against attendance for a lab
          session you pick — computed live, so it always reflects the latest attendance
          marks regardless of when they were entered relative to a submission.
        </p>
      </div>

      <Card className="mb-6">
        <CardContent className="p-4 flex items-end gap-4">
          <div className="flex-1 max-w-xs">
            <Select value={sessionId} onValueChange={setSessionId}>
              <SelectTrigger aria-label="Lab session">
                <SelectValue placeholder="Select a lab session" />
              </SelectTrigger>
              <SelectContent>
                {(sessions.data ?? []).map((s) => (
                  <SelectItem key={s.sessionId} value={String(s.sessionId)}>
                    {s.sessionDate}
                    {s.groupId ? "" : " (Whole class)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {sessions.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">No lab sessions recorded for this class yet.</p>
          )}
        </CardContent>
      </Card>

      {!sessions.data && sessions.error && (
        <LoadError what="the lab sessions" error={sessions.error} onRetry={sessions.refetch} />
      )}
      {report.isLoading && <div className="text-center py-8">Loading...</div>}
      {!report.data && report.error && (
        <LoadError what="the attendance report" error={report.error} onRetry={report.refetch} />
      )}

      {report.data && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="grid grid-cols-[1fr_auto_auto] px-4 py-2 border-b border-border bg-muted/30 text-xs font-medium text-muted-foreground">
            <span>Student</span>
            <span>Submitted</span>
            <span>Attendance</span>
          </div>
          {report.data.length === 0 ? (
            <div className="text-center py-12 text-sm text-muted-foreground">
              No submissions for this assignment yet.
            </div>
          ) : (
            report.data.map((row) => (
              <div
                key={row.submissionId}
                className="grid grid-cols-[1fr_auto_auto] items-center px-4 py-3 border-b border-border last:border-0 gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {row.firstName} {row.lastName}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">{row.email}</p>
                </div>
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  {formatDayTime(row.submittedAt)}
                </span>
                {statusBadge(row.attendanceStatus)}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default AttendanceReport;
