import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDayTime } from "@/lib/dates";
import { formatScore } from "@/lib/scores";
import { FullSubmission } from "@/types/Submission";

const whatIsReplaced = (submission: FullSubmission, maxPoints?: number): string => {
  const already = `You already submitted this problem on ${formatDayTime(submission.submittedAt)}`;
  const keeps = "If the new one does not compile, the earlier one stays.";
  if (submission.gradingStatus === "pending") {
    return `${already}. The new submission replaces it. ${keeps}`;
  }
  const score = submission.finalScore ?? submission.autoScore ?? submission.manualScore ?? 0;
  const graded = submission.gradesReleased === false
    ? "and it's been graded, but the grade isn't released to you yet"
    : `and it's been graded (${formatScore(score)}/${maxPoints ?? "—"})`;
  return `${already} ${graded}. The new submission replaces it, together with its grade and feedback. ${keeps}`;
};

interface Props {
  open: boolean;
  /** The earlier submission. */
  submission: FullSubmission;
  maxPoints?: number;
  onConfirm: () => void;
  onClose: () => void;
}

const ResubmitDialog = ({ open, submission, maxPoints, onConfirm, onClose }: Props) => (
  <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>Submit again?</AlertDialogTitle>
        <AlertDialogDescription>
          {whatIsReplaced(submission, maxPoints)}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction onClick={onConfirm}>Submit Again</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

export default ResubmitDialog;
