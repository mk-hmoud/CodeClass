import { ReactNode, useState } from "react";
import { useForm } from "react-hook-form";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage } from "@/lib/apiError";
import { formatScore } from "@/lib/scores";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { updateManualGrade } from "@/services/GradesService";
import { FullSubmission, GradedSubmission } from "@/types/Submission";

interface Props {
  submission: FullSubmission;
  gradingType: "Automatic" | "Manual" | "Hybrid";
  /** What the problem is worth. */
  maxScore: number;
  /** Whether another submission waits for a grade. */
  hasNext?: boolean;
  /** `goOn`: the instructor wants the next submission to grade. */
  onSubmitGrade: (update: GradedSubmission, goOn: boolean) => void;
  onShowTests: () => void;
}

/** The hybrid score, to two decimals like the server stores it. */
const average = (a: number, b: number) => Number(((a + b) / 2).toFixed(2));

const ScoreBlock = ({ label, value, max, sub }: { label: string; value: number; max: number; sub?: string }) => (
  <div>
    <p className="text-xs text-muted-foreground mb-1">{label}</p>
    <p className="text-3xl font-bold tabular-nums">
      {formatScore(value)}<span className="text-base text-muted-foreground font-normal">/{max}</span>
    </p>
    {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
  </div>
);

const HybridBanner = ({ children }: { children: ReactNode }) => (
  <div className="p-3 bg-info/10 border border-info/25 rounded-lg">
    <p className="text-xs font-semibold text-info mb-0.5">Hybrid Grading</p>
    <p className="text-xs text-muted-foreground">{children}</p>
  </div>
);

const GradeForm = ({ submission, gradingType, maxScore, hasNext, onSubmitGrade, onCancel }: Omit<Props, "onShowTests"> & {
  /** Given when a saved grade is being changed. */
  onCancel?: () => void;
}) => {
  // The score stays text while it is typed, so "8." and an empty field are possible.
  const form = useForm({
    defaultValues: { score: submission.manualScore == null ? "" : formatScore(submission.manualScore), feedback: submission.feedback ?? "" },
  });
  const typed = form.watch("score");
  const guard = useLeaveGuard(form.formState.isDirty);

  const save = (goOn: boolean) => async ({ score, feedback }: { score: string; feedback: string }) => {
    const manualScore = Number(score);
    try {
      const result = await updateManualGrade({ submissionId: submission.submissionId, manualScore, feedback });
      toast.success("Grade saved");
      guard.release();
      onSubmitGrade({
        submissionId: result.submissionId,
        finalScore: result.finalScore,
        gradingStatus: result.gradingStatus as GradedSubmission["gradingStatus"],
        manualScore,
        feedback,
      }, goOn);
    } catch (err) {
      toast.error(apiErrorMessage(err, "Could not save grade"));
    }
  };

  // Changing one grade is not going through the list.
  const goOnToNext = hasNext && !onCancel;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(save(false))} noValidate className="space-y-4">
        <FormField
          control={form.control}
          name="score"
          rules={{
            validate: (value) => {
              if (value.trim() === "") return "Enter a score";
              const score = Number(value);
              return (score >= 0 && score <= maxScore) || `The score must be between 0 and ${maxScore}`;
            },
          }}
          render={({ field }) => (
            <FormItem>
              <FormLabel>{gradingType === "Hybrid" ? "Instructor Score" : "Score"} (0–{maxScore})</FormLabel>
              <FormControl>
                <Input type="number" min={0} max={maxScore} step="any" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {gradingType === "Hybrid" && (
          <div className="flex items-center justify-between text-sm px-3 py-2 bg-info/10 border border-info/25 rounded-lg">
            <span className="text-xs text-muted-foreground">Calculated final score</span>
            <span className="font-bold text-info">
              {typed.trim() === "" ? "—" : average(submission.autoScore ?? 0, Number(typed))}/{maxScore}
            </span>
          </div>
        )}
        <FormField
          control={form.control}
          name="feedback"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Feedback</FormLabel>
              <FormControl>
                <Textarea placeholder="Provide feedback for the student…" className="min-h-28 resize-none" {...field} />
              </FormControl>
            </FormItem>
          )}
        />
        <div className="flex gap-2">
          {onCancel && (
            <Button type="button" variant="outline" className="flex-1" disabled={form.formState.isSubmitting} onClick={onCancel}>Cancel</Button>
          )}
          <Button type="submit" variant={goOnToNext ? "outline" : "default"} className="flex-1" disabled={form.formState.isSubmitting}>Save grade</Button>
          {goOnToNext && (
            <Button type="button" className="flex-1" disabled={form.formState.isSubmitting} onClick={form.handleSubmit(save(true))}>Save and next</Button>
          )}
        </div>
      </form>
      {guard.dialog}
    </Form>
  );
};

const SavedGrade = ({ submission, gradingType, maxScore }: Pick<Props, "submission" | "gradingType" | "maxScore">) => (
  <>
    <ScoreBlock label="Instructor Score" value={submission.manualScore ?? 0} max={maxScore} sub="Manually graded by instructor" />
    {gradingType === "Hybrid" && (
      <div className="pt-4 border-t border-border">
        <p className="text-xs text-muted-foreground mb-1">Final Score</p>
        <p className="text-3xl font-bold text-info tabular-nums">
          {formatScore(submission.finalScore ?? 0)}<span className="text-base text-muted-foreground font-normal">/{maxScore}</span>
        </p>
      </div>
    )}
    {submission.feedback && (
      <div className="pt-4 border-t border-border">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Feedback</p>
        <div className="p-3 bg-muted/30 rounded-lg text-sm whitespace-pre-wrap">{submission.feedback}</div>
      </div>
    )}
  </>
);

/** The grade of one submission: the system's, and the instructor's to give. */
const GradingPanel = ({ submission, gradingType, maxScore, hasNext, onSubmitGrade, onShowTests }: Props) => {
  const isGraded = submission.gradingStatus === "graded";
  const [editing, setEditing] = useState(false);
  const systemScore = (sub: string) => <ScoreBlock label="System Score" value={submission.autoScore ?? 0} max={maxScore} sub={sub} />;

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-border">
        <h2 className="font-semibold text-sm">Grading</h2>
      </div>
      <div className="p-5 space-y-5">
        {gradingType === "Automatic" ? (
          <>
            {systemScore("Based on automated test results")}
            <div className="pt-4 border-t border-border">
              <p className="text-xs text-muted-foreground mb-3">This assignment is automatically graded. The system score is final.</p>
              <Button variant="outline" size="sm" onClick={onShowTests}>View Test Results</Button>
            </div>
          </>
        ) : (
          <>
            {gradingType === "Hybrid" && (
              <>
                <HybridBanner>
                  {isGraded ? "Graded using both automated tests and instructor review." : "Auto-graded. Requires instructor review and final score."}
                </HybridBanner>
                {systemScore("Automated tests")}
              </>
            )}
            {isGraded && !editing ? (
              <>
                <SavedGrade submission={submission} gradingType={gradingType} maxScore={maxScore} />
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
                  <Pencil size={13} />Edit grade
                </Button>
              </>
            ) : (
              <GradeForm
                submission={submission}
                gradingType={gradingType}
                maxScore={maxScore}
                hasNext={hasNext}
                onSubmitGrade={(update, goOn) => { setEditing(false); onSubmitGrade(update, goOn); }}
                onCancel={isGraded ? () => setEditing(false) : undefined}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default GradingPanel;
