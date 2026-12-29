import React, { useEffect, useState } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import BackButton from "@/components/BackButton";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { toast } from "sonner";
import { Save } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import BasicInfoSection from "@/components/instructor/assignment/creation/BasicInfoSection";
import ProblemSetBuilder, { ProblemSetItem } from "@/components/instructor/assignment/creation/ProblemSetBuilder";
import SubmissionSettingsSection from "@/components/instructor/assignment/creation/SubmissionSettingsSection";
import ScheduleSection from "@/components/instructor/assignment/creation/ScheduleSection";
import ConfirmationDialog from "@/components/instructor/assignment/creation/ConfirmationDialog";
import { FormValues, formSchema } from "@/lib/assignmentUtils";
import { createAssignment } from "@/services/AssignmentService";
import { getProblems } from "@/services/ProblemService";
import { AssignmentCreationData } from "@/types/Assignment";
import { useQueryClient } from "@tanstack/react-query";
import { apiErrorMessage } from "@/lib/apiError";
import { keys, useLanguages } from "@/hooks/queries";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { usePageTitle } from "@/hooks/usePageTitle";

const CreateAssignmentPage: React.FC = () => {
  usePageTitle("New assignment");
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const { classroomId } = useParams<{ classroomId: string }>();

  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [formData, setFormData] = useState<FormValues | null>(null);
  const [problemSet, setProblemSet] = useState<ProblemSetItem[]>([]);

  // Pre-load the problem set when arriving from "Draft a set → create assignment
  // with these" (ids passed via nav state). Fetched from the bank and kept in the
  // given order; points/languages are set here like the picker's own confirmAdd.
  useEffect(() => {
    const ids = (location.state as { preselectedProblemIds?: number[] } | null)?.preselectedProblemIds;
    if (!ids?.length) return;
    client.fetchQuery({ queryKey: keys.problems, queryFn: getProblems })
      .then((bank) => {
        const byId = new Map(bank.map((p) => [p.problemId, p]));
        const items: ProblemSetItem[] = ids
          .map((id) => byId.get(id))
          .filter((p): p is NonNullable<typeof p> => !!p)
          .map((problem) => ({ problem, points: 100, languages: [], codeByLanguage: {}, libraryIds: [], overrides: {} }));
        if (items.length) setProblemSet(items);
      })
      .catch(() => toast.error("Failed to load the drafted problems. Add them from the problem list."));
    // Run once for the ids handed in at navigation time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      problemId: "",
      groupId: "",
      title: "",
      description: "",
      points: 0,
      grading_method: "Automatic",
      grade_release_mode: "immediate",
      enable_max_submissions: false,
      max_submissions: 3,
      labs_only: false,
      publish_immediately: false,
      publish_date: undefined,
      publish_time: "12:00",
      due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      due_time: "23:59",
      programming_languages: [],
    },
  });

  const guard = useLeaveGuard(form.formState.isDirty || problemSet.length > 0);
  const watchEnableSubmissionAttempts = form.watch("enable_max_submissions");
  const watchPublishImmediately = form.watch("publish_immediately");

  const { data: languages } = useLanguages();

  const primaryProblem = problemSet[0]?.problem ?? null;
  const singleProblem = problemSet.length === 1;
  const totalPoints = problemSet.reduce((s, it) => s + (Number(it.points) || 0), 0);
  // Per-problem test-case overrides only apply when the assignment targets a group.
  const hasGroup = !!form.watch("groupId");

  // The problem set is outside the form, so zod does not check it.
  const [showProblemErrors, setShowProblemErrors] = useState(false);
  const problemsError = problemSet.length === 0 ? "Add at least one problem." : null;
  const needsLanguage = (it: ProblemSetItem) => it.problem.runtime !== "systems" && it.languages.length === 0;

  const at = (date: Date, time: string): Date => {
    const moment = new Date(date);
    const [h, m] = time.split(":");
    moment.setHours(parseInt(h, 10), parseInt(m, 10), 0, 0);
    return moment;
  };

  /** When students first see it; null while the date or time is not filled in. */
  const publishMoment = (data: FormValues): Date | null =>
    data.publish_immediately ? new Date()
    : data.publish_date && data.publish_time ? at(data.publish_date, data.publish_time)
    : null;

  /** Puts each problem next to its field. */
  const checkRest = (data: FormValues): boolean => {
    setShowProblemErrors(true);
    let ok = !problemsError && !problemSet.some(needsLanguage);
    const refuse = (field: "title" | "publish_date" | "publish_time" | "due_date" | "due_time", message: string) => {
      form.setError(field, { message }, { shouldFocus: ok });
      ok = false;
    };
    if (problemSet.length > 1 && !data.title?.trim()) refuse("title", "Give an assignment with several problems a title.");
    const publish = publishMoment(data);
    if (!publish && !data.publish_date) refuse("publish_date", "Choose a publish date, or turn on Publish Immediately.");
    if (!publish && !data.publish_time) refuse("publish_time", "Choose a publish time.");
    if (!data.due_time) refuse("due_time", "Choose a due time.");
    else if (publish && at(data.due_date, data.due_time) <= publish) refuse("due_date", "The due date must be after the publish date.");
    return ok;
  };

  const sayWhatIsWrong = () => {
    toast.error("Some fields need your attention. They are marked in red.");
    // The marks are drawn after this.
    setTimeout(() => document.querySelector("[data-form-error]")?.scrollIntoView({ block: "center" }));
  };

  const onSubmit = (data: FormValues) => {
    if (!checkRest(data)) return sayWhatIsWrong();
    form.setValue("points", totalPoints);
    setFormData({ ...data, points: totalPoints });
    setShowConfirmDialog(true);
  };

  const onError = () => {
    setShowProblemErrors(true);
    sayWhatIsWrong();
  };

  const handleConfirmCreate = async () => {
    const publishDate = formData && publishMoment(formData);
    if (!publishDate || problemSet.length === 0) return;

    const dueDate = at(formData.due_date, formData.due_time);

    const langId = (name: string) => languages?.find((l) => l.name === name)?.language_id || 0;
    const problems = problemSet.map((it, i) => ({
      problemId: it.problem.problemId,
      points: Number(it.points) || 0,
      position: i,
      languages: it.problem.runtime === "systems"
        ? []
        : it.languages.map((name) => ({ languageId: langId(name), initial_code: it.codeByLanguage[name] || "" })),
      libraryIds: it.problem.runtime === "systems" ? [] : (it.libraryIds ?? []),
    }));

    // Flatten every problem's per-group test-case overrides into the one flat
    // array the API takes (test_case_id already identifies the problem).
    const problemOverrides = problemSet.flatMap((it) =>
      Object.entries(it.overrides).map(([tcId, v]) => ({
        testCaseId: Number(tcId),
        input: v.input.trim() || undefined,
        expectedOutput: v.expectedOutput.trim() || undefined,
      }))
    ).filter((o) => o.input || o.expectedOutput);

    const payload: AssignmentCreationData = {
      classroomId: Number(classroomId),
      problemId: problems[0].problemId,
      problems,
      title: formData.title || primaryProblem?.title || "",
      description: formData.description || (singleProblem ? primaryProblem?.description : "") || "",
      points: totalPoints,
      grading_method: formData.grading_method,
      grade_release_mode: formData.grading_method === "Manual" ? "immediate" : formData.grade_release_mode,
      max_submissions: formData.enable_max_submissions ? formData.max_submissions : undefined,
      publish_date: publishDate,
      due_date: dueDate,
      labs_only: formData.labs_only,
      groupId: formData.groupId ? Number(formData.groupId) : undefined,
      testCaseOverrides: formData.groupId ? problemOverrides : undefined,
      languages: problems[0].languages,
    };

    try {
      await createAssignment(payload);
      toast.success("Assignment created successfully");
      setShowConfirmDialog(false);
      guard.leave(`/instructor/classrooms/${classroomId}/view`);
    } catch (err) {
      toast.error(apiErrorMessage(err, "Could not create the assignment"));
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      <div className="border-b border-border bg-gradient-to-br from-background via-background to-muted/30">
        <div className="max-w-5xl mx-auto px-6 py-6">
          <BackButton onClick={() => navigate(`/instructor/classrooms/${classroomId}/view`)} className="mb-5">
            Back to class
          </BackButton>
          <h1 className="text-2xl font-bold">New assignment</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Add one or more problems, then set how the assignment is graded and scheduled.
          </p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit, onError)} className="flex-1 flex flex-col">
          <div className="max-w-5xl mx-auto w-full px-6 py-6 space-y-6">
            <ProblemSetBuilder value={problemSet} onChange={setProblemSet} languages={languages} hasGroup={hasGroup} error={showProblemErrors ? problemsError : null} needsLanguage={showProblemErrors ? needsLanguage : undefined} />

            <BasicInfoSection
              form={form}
              classroomId={Number(classroomId)}
              primaryProblem={primaryProblem}
              singleProblem={singleProblem}
            />

            <SubmissionSettingsSection
              form={form}
              watchEnableSubmissionAttempts={watchEnableSubmissionAttempts}
            />

            <ScheduleSection
              form={form}
              watchPublishImmediately={watchPublishImmediately}
            />
          </div>

          <div className="max-w-5xl mx-auto w-full px-6 py-6 flex justify-end">
            <Button type="submit" className="gap-2" disabled={form.formState.isSubmitting}>
              <Save size={16} />
              Create assignment
            </Button>
          </div>
        </form>
      </Form>

      <ConfirmationDialog
        open={showConfirmDialog}
        onOpenChange={setShowConfirmDialog}
        formData={formData}
        publishAt={formData && publishMoment(formData)}
        problemTitle={primaryProblem?.title}
        problems={problemSet.map((it) => ({ title: it.problem.title, points: Number(it.points) || 0 }))}
        onConfirm={handleConfirmCreate}
      />
      {guard.dialog}
    </div>
  );
};

export default CreateAssignmentPage;
