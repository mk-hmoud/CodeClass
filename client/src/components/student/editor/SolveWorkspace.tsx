import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import BackButton from "@/components/BackButton";
import LoadError from "@/components/LoadError";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import CodePane, { CodePaneHandle } from "./CodePane";
import EditorHeader from "./EditorHeader";
import EditorSpinner from "./EditorSpinner";
import EditorToolbar from "./EditorToolbar";
import ProblemPanel from "./ProblemPanel";
import ResubmitDialog from "./ResubmitDialog";
import ResultsPanel, { ResultTab } from "./ResultsPanel";
import SubmissionBar from "./SubmissionBar";
import SystemsPane, { SystemsPaneHandle } from "./SystemsPane";
import { useDraft } from "./useDraft";
import { useJudge, Work } from "./useJudge";
import { keys, useReload, useRemainingAttempts } from "@/hooks/queries";
import { useIsCompactLayout, useIsPhone } from "@/hooks/use-media-query";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { LANGUAGE_LABELS } from "@/lib/assignmentUtils";
import { SHORTCUTS } from "@/lib/shortcuts";
import { getMySubmission } from "@/services/AssignmentService";
import { Assignment } from "@/types/Assignment";
import { FullSubmission } from "@/types/Submission";
import { JudgeVerdict } from "@/types/TestCase";
import { CodeDraft, getCodeDraft, removeCodeDraft, saveCodeDraft } from "@/utils/CodeDraftManager";

interface Props {
  /** With the problem being solved as its `problem`. */
  assignment: Assignment;
  preview: boolean;
  onBack: () => void;
}

/** What a phone shows, as it has room for one panel. */
type View = "problem" | "code" | "results";
const PHONE_PANEL = "mt-0 flex-1 min-h-0 data-[state=inactive]:hidden";

/** What the editor opens on: an unfinished draft, else the last submission (so
 *  that coming back shows what was handed in), else the starter code. */
const startFrom = (assignment: Assignment, submission: FullSubmission | null, draft: CodeDraft | null): Work => {
  const languages = assignment.languages ?? [];
  const known = (test: (l: (typeof languages)[number]["language"]) => boolean) =>
    languages.find((l) => test(l.language))?.language.name;
  return {
    code: draft?.code ?? submission?.code ?? languages[0]?.initial_code ?? "",
    language: known((l) => l.name === draft?.language)
      ?? known((l) => l.language_id === submission?.languageId)
      ?? languages[0]?.language.name ?? "",
    files: draft?.files ?? submission?.files,
  };
};

const Workbench = ({ assignment, preview, onBack, earlier }: Props & { earlier: FullSubmission | null }) => {
  const { assignmentId, problem } = assignment;
  const isCompact = useIsCompactLayout();
  // Decided once: changing it, as when a phone is turned, would start the editor anew.
  const phoneNow = useIsPhone();
  const [isPhone] = useState(phoneNow);
  const [view, setView] = useState<View>("problem");
  const reload = useReload();
  const isSystems = problem?.runtime === "systems";
  const isImageProblem = problem?.outputType === "image";
  const testCases = problem?.testCases ?? [];
  const languages = assignment.languages?.map((l) => l.language.name) ?? [];
  const starterCode = (language: string) =>
    assignment.languages?.find((l) => l.language.name === language)?.initial_code ?? "";
  // A score is out of this problem's own points, not the whole assignment's.
  const maxPoints = assignment.problems?.find((ap) => ap.problem?.problemId === problem?.problemId)?.points
    ?? assignment.points;

  const [draft] = useState(() => getCodeDraft(assignmentId, problem?.problemId));
  const [start] = useState(() => startFrom(assignment, earlier, draft));
  useEffect(() => {
    if (draft && !isSystems) toast.info("Loaded your previously saved draft");
  }, [draft, isSystems]);

  const codePane = useRef<CodePaneHandle>(null);
  const systemsPane = useRef<SystemsPaneHandle>(null);
  const [language, setLanguage] = useState(start.language);
  // What was typed per language, so switching back and forth loses nothing.
  const codeByLanguage = useRef<Record<string, string>>({});
  const getWork = (): Work => isSystems
    ? { code: "", language: "c", files: systemsPane.current?.getFiles() ?? [] }
    : { code: codePane.current?.getCode() ?? "", language };

  const { status: saveStatus, setStatus: setSaveStatus, save } = useDraft(() => {
    const work = getWork();
    return saveCodeDraft(
      assignmentId, work.code, work.language, assignment.title, assignment.classroomId, problem?.problemId, work.files
    );
  });

  // null means unlimited. An instructor who previews has none, nor a submission.
  const remainingAttempts = useRemainingAttempts(assignmentId, !preview, problem?.problemId).data ?? null;
  const [submission, setSubmission] = useState(earlier);
  const [askReset, setAskReset] = useState(false);
  const [askResubmit, setAskResubmit] = useState(false);
  // An earlier submission shows its result at once, without submitting again.
  const [resultTab, setResultTab] = useState<ResultTab>(earlier ? "submit" : "cases");
  const [activeCase, setActiveCase] = useState(testCases[0]?.testCaseId);

  const handleGraded = (work: Work, verdict: JudgeVerdict) => {
    // Only if nothing was typed while the judge was busy.
    if (JSON.stringify(getWork()) === JSON.stringify(work)) {
      removeCodeDraft(assignmentId, problem?.problemId);
      setSaveStatus("saved");
    }
    // The new submission is graded, so it has replaced the earlier one and
    // its grade. Show that without another request.
    setSubmission((prev) => ({
      submissionId: prev?.submissionId ?? 0,
      studentId: prev?.studentId ?? 0,
      studentName: prev?.studentName ?? "",
      assignmentId,
      languageId: assignment.languages?.find((l) => l.language.name === work.language)?.language.language_id ?? prev?.languageId ?? 0,
      code: work.code,
      files: work.files,
      submittedAt: new Date().toISOString(),
      passedTests: verdict.metrics?.passedTests ?? null,
      totalTests: verdict.metrics?.totalTests ?? null,
      gradingStatus: "pending",
      autoScore: null,
      manualScore: null,
      finalScore: null,
      gradesReleased: true,
      feedback: undefined,
      verdict,
    }));
    void reload(keys.progress(assignmentId));
  };

  const judge = useJudge({ assignment, preview, getWork, earlier: earlier?.verdict, onGraded: handleGraded });

  const handleRun = async () => {
    if (judge.isWorking) return;
    setView("results");
    setResultTab("run");
    if (await judge.run()) setActiveCase(testCases[0]?.testCaseId);
  };

  const submitNow = async () => {
    if (remainingAttempts !== null && remainingAttempts <= 0) {
      toast.error("No submission attempts remaining");
      return;
    }
    setView("results");
    setResultTab("submit");
    await judge.submit();
    // The server decides what counts as an attempt, so ask it.
    void reload(keys.attempts(assignmentId));
  };

  // Ask first whenever there is an earlier submission: once the new one is
  // graded it replaces the earlier one and its grade.
  const handleSubmit = () => {
    if (judge.isWorking) return;
    if (submission && !preview) setAskResubmit(true);
    else void submitNow();
  };

  const handleLanguageChange = (next: string) => {
    codeByLanguage.current[language] = getWork().code;
    setLanguage(next);
    codePane.current?.setCode(codeByLanguage.current[next] ?? starterCode(next));
  };

  const handleReset = () => {
    setAskReset(false);
    if (isSystems) systemsPane.current?.resetActiveFile();
    else codePane.current?.setCode(starterCode(language));
    toast.info(isSystems ? "File reset to its starter code" : "Code reset to default");
  };

  const problemPanel = <ProblemPanel assignment={assignment} remainingAttempts={remainingAttempts} />;
  const resultsPanel = (
    <ResultsPanel
      judge={judge}
      tab={resultTab}
      onTabChange={setResultTab}
      testCases={testCases}
      activeId={activeCase}
      onSelect={setActiveCase}
      isImageProblem={isImageProblem}
    />
  );
  const editorColumn = (
    <div className="h-full flex flex-col">
      <EditorToolbar
        isSystems={isSystems}
        languages={languages}
        language={language}
        onLanguageChange={handleLanguageChange}
        onReset={() => setAskReset(true)}
        judge={judge}
        canSubmit={remainingAttempts === null || remainingAttempts > 0}
        onRun={handleRun}
        onSubmit={handleSubmit}
      />
      {isSystems ? (
        <SystemsPane
          ref={systemsPane}
          files={problem?.files ?? []}
          initialFiles={start.files}
          onChange={() => setSaveStatus("unsaved")}
        />
      ) : (
        <CodePane
          ref={codePane}
          initialCode={start.code}
          language={language}
          onChange={() => setSaveStatus("unsaved")}
          onRun={handleRun}
          onSubmit={handleSubmit}
        />
      )}
      <div className="hidden sm:flex items-center gap-4 px-3 py-1 border-t border-border bg-muted/30 text-xs text-muted-foreground shrink-0">
        <span>{isSystems ? "C (systems)" : (LANGUAGE_LABELS[language] ?? language)}</span>
        {!isSystems && <span className="ml-auto">{SHORTCUTS.run} to run · {SHORTCUTS.submit} to submit</span>}
      </div>
    </div>
  );

  return (
    <TooltipProvider>
      <div className="h-full flex flex-col bg-background overflow-hidden">
        <EditorHeader
          assignmentTitle={assignment.title}
          title={problem?.title ?? assignment.title}
          preview={preview}
          remainingAttempts={remainingAttempts}
          saveStatus={saveStatus}
          onSave={() => save()}
          onBack={onBack}
        />
        {submission && (
          <SubmissionBar submission={submission} maxPoints={maxPoints} releaseMode={assignment.grade_release_mode} />
        )}

        {isPhone ? (
          <Tabs value={view} onValueChange={(v) => setView(v as View)} className="flex-1 min-h-0 flex flex-col">
            <div className="shrink-0 p-2 border-b border-border">
              <TabsList className="grid grid-cols-3 w-full">
                <TabsTrigger value="problem">Problem</TabsTrigger>
                <TabsTrigger value="code">Code</TabsTrigger>
                <TabsTrigger value="results">Results</TabsTrigger>
              </TabsList>
            </div>
            {/* All three stay mounted, so switching loses nothing. */}
            <TabsContent forceMount value="problem" className={PHONE_PANEL}>{problemPanel}</TabsContent>
            <TabsContent forceMount value="code" className={PHONE_PANEL}>{editorColumn}</TabsContent>
            <TabsContent forceMount value="results" className={PHONE_PANEL}>{resultsPanel}</TabsContent>
          </Tabs>
        ) : (
          <div className="flex-1 overflow-hidden">
            <ResizablePanelGroup direction={isCompact ? "vertical" : "horizontal"} className="h-full">
              {/* Left column (top, when stacked) */}
              <ResizablePanel defaultSize={isCompact ? 45 : 38} minSize={isCompact ? 25 : 22} maxSize={isCompact ? 70 : 55}>
                <ResizablePanelGroup direction="vertical" className="h-full">
                  <ResizablePanel defaultSize={58} minSize={25}>{problemPanel}</ResizablePanel>
                  <ResizableHandle withHandle />
                  <ResizablePanel defaultSize={42} minSize={22}>{resultsPanel}</ResizablePanel>
                </ResizablePanelGroup>
              </ResizablePanel>

              <ResizableHandle withHandle />

              {/* Editor column (bottom, when stacked) */}
              <ResizablePanel defaultSize={isCompact ? 55 : 62} minSize={isCompact ? 30 : 35}>{editorColumn}</ResizablePanel>
            </ResizablePanelGroup>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={askReset}
        title={isSystems ? "Reset this file?" : "Reset your code?"}
        description={`${isSystems ? "What you wrote in the open file" : "What you wrote"} is replaced with the starter code. Copy it first if you may want it back.`}
        confirmLabel={isSystems ? "Reset file" : "Reset code"}
        cancelLabel="Keep my code"
        onCancel={() => setAskReset(false)}
        onConfirm={handleReset}
      />
      {submission && (
        <ResubmitDialog
          open={askResubmit}
          submission={submission}
          maxPoints={maxPoints}
          onConfirm={() => void submitNow()}
          onClose={() => setAskResubmit(false)}
        />
      )}
    </TooltipProvider>
  );
};

/**
 * Solving one problem. Waits for the student's earlier submission: opening on
 * starter code because the request failed would look as if the submitted work
 * were gone. Mount it anew for another problem, as everything starts from here.
 */
const SolveWorkspace = (props: Props) => {
  const { assignment: { assignmentId, problem }, preview, onBack } = props;
  const problemId = problem?.problemId;
  // undefined while loading. An instructor who previews has no submission.
  const [earlier, setEarlier] = useState<FullSubmission | null | undefined>(preview ? null : undefined);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    if (preview) return;
    setError(null);
    getMySubmission(assignmentId, problemId).then(setEarlier).catch(setError);
  }, [assignmentId, problemId, preview]);
  useEffect(load, [load]);

  if (error) {
    return (
      <div className="h-full p-6">
        <BackButton onClick={onBack} className="mb-6">Back to assignment</BackButton>
        <LoadError what="your earlier submission" error={error} onRetry={load} />
      </div>
    );
  }
  if (earlier === undefined) return <EditorSpinner className="h-full" />;
  return <Workbench {...props} earlier={earlier} />;
};

export default SolveWorkspace;
