import { Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDayTime } from "@/lib/dates";
import { formatScore, scoreColor } from "@/lib/scores";
import { cn } from "@/lib/utils";
import { Assignment } from "@/types/Assignment";
import { FullSubmission } from "@/types/Submission";

interface Props {
  submission: FullSubmission;
  maxPoints?: number;
  releaseMode: Assignment["grade_release_mode"];
}

/** When the student last submitted, with the grade and feedback they may see. */
const SubmissionBar = ({ submission, maxPoints, releaseMode }: Props) => (
  <>
    <div className="shrink-0 flex items-center gap-2 px-3 py-1.5 border-b border-border bg-muted/30 text-xs">
      <Send size={11} className="text-muted-foreground" />
      <span className="text-muted-foreground">
        Submitted {formatDayTime(submission.submittedAt)}
      </span>
      {(submission.gradingStatus === "graded" || submission.gradingStatus === "system graded") &&
      submission.gradesReleased === false ? (
        <Badge variant="outline" className="text-[10px] h-4 px-1.5">
          {releaseMode === "on_deadline"
            ? "Grade shown after the deadline"
            : "Waiting for grade"}
        </Badge>
      ) : submission.gradingStatus === "graded" ? (
        <Badge variant="outline" className={cn("text-xs px-1.5", scoreColor(submission.finalScore, maxPoints))}>
          {formatScore(submission.finalScore)}/{maxPoints ?? "—"}
        </Badge>
      ) : submission.gradingStatus === "system graded" ? (
        <Badge variant="outline" className={cn("text-xs px-1.5", scoreColor(submission.autoScore, maxPoints))}>
          {formatScore(submission.autoScore)}/{maxPoints ?? "—"}
        </Badge>
      ) : (
        <Badge variant="warning" className="text-[10px] h-4 px-1.5">Waiting for grade</Badge>
      )}
    </div>
    {submission.feedback && (
      <div className="shrink-0 max-h-28 overflow-y-auto px-3 py-2 border-b border-border text-sm">
        <span className="font-medium">Instructor feedback: </span>
        <span className="whitespace-pre-wrap text-muted-foreground">{submission.feedback}</span>
      </div>
    )}
  </>
);

export default SubmissionBar;
