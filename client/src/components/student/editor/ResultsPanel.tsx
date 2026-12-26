import { useState } from "react";
import { Play, Send, Terminal, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import CaseResults from "./CaseResults";
import ImageLightbox from "./ImageLightbox";
import SubmitResults from "./SubmitResults";
import { passedCount, useJudge } from "./useJudge";
import { cn } from "@/lib/utils";
import { JudgeVerdict, TestCase } from "@/types/TestCase";

export type ResultTab = "cases" | "run" | "submit";

const VerdictError = ({ verdict }: { verdict: JudgeVerdict }) => {
  const err = verdict.error;
  if (!err) return null;
  return (
    <div className="rounded-lg border border-destructive/40 bg-destructive/5 overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2 bg-destructive/10 border-b border-destructive/20">
        <XCircle size={14} className="text-destructive" />
        <span className="text-sm font-medium text-destructive">
          {verdict.status === "compile_error" ? "Compilation Failed" : "System Error"}
        </span>
      </div>
      <div className="p-3 font-mono text-xs text-destructive whitespace-pre-wrap leading-relaxed">
        {err.errorMessage}
      </div>
      {err.fullError && err.fullError !== err.errorMessage && (
        <details className="border-t border-destructive/20">
          <summary className="cursor-pointer px-3 py-1.5 text-xs text-destructive/70 hover:text-destructive select-none">
            Full output
          </summary>
          <div className="p-3 font-mono text-xs text-destructive/80 whitespace-pre-wrap bg-destructive/5">
            {err.fullError}
          </div>
        </details>
      )}
    </div>
  );
};

interface Props {
  judge: Pick<ReturnType<typeof useJudge>, "isRunning" | "isWorking" | "runVerdict" | "submitVerdict">;
  tab: ResultTab;
  onTabChange: (tab: ResultTab) => void;
  testCases: TestCase[];
  activeId?: number;
  onSelect: (testCaseId?: number) => void;
  isImageProblem: boolean;
}

/** The test cases, and what became of the last run and submission. */
const ResultsPanel = ({ judge, tab, onTabChange, testCases, activeId, onSelect, isImageProblem }: Props) => {
  const { isRunning, isWorking, runVerdict, submitVerdict } = judge;
  const [enlarged, setEnlarged] = useState<string | null>(null);
  const verdict = tab === "submit" ? submitVerdict : runVerdict;
  const testResults = verdict.testResults ?? [];
  const totalTests = verdict.metrics?.totalTests ?? 0;
  const passed = passedCount(verdict, isImageProblem);
  const allPassed = totalTests > 0 && passed === totalTests;
  const runPassed = passedCount(runVerdict, isImageProblem);

  const renderBody = () => {
    if (verdict.status === "compile_error" || verdict.status === "system_error") return <VerdictError verdict={verdict} />;
    if (isWorking) {
      return (
        <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
          <div className="relative">
            <div className="w-10 h-10 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
          </div>
          <p className="text-sm">{isRunning ? "Running your code…" : "Submitting…"}</p>
        </div>
      );
    }
    if (tab === "submit" && verdict.status === "completed") {
      return (
        <>
          <p role="status" className={cn("mb-4 text-sm font-semibold", isImageProblem ? "text-foreground" : allPassed ? "text-success" : "text-destructive")}>
            {isImageProblem
              ? `Submitted: a picture for ${passed} of ${totalTests} tests`
              : `Submitted: ${passed} of ${totalTests} tests passed`}
          </p>
          <SubmitResults verdict={verdict} isImageProblem={isImageProblem} onEnlarge={setEnlarged} />
        </>
      );
    }
    return (
      <CaseResults
        testCases={testCases}
        testResults={testResults}
        activeId={activeId}
        onSelect={onSelect}
        isImageProblem={isImageProblem}
        onEnlarge={setEnlarged}
      />
    );
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Panel header */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-border shrink-0">
        <Tabs value={tab} onValueChange={(v) => onTabChange(v as ResultTab)}>
          <TabsList className="h-7 bg-transparent gap-0 p-0">
            <TabsTrigger value="cases" className="h-7 px-2.5 text-xs data-[state=active]:bg-muted data-[state=active]:text-foreground rounded">
              <Terminal size={11} className="mr-1" />Tests
            </TabsTrigger>
            <TabsTrigger value="run" className="h-7 px-2.5 text-xs data-[state=active]:bg-muted data-[state=active]:text-foreground rounded">
              <Play size={11} className="mr-1" />Run result
              {runVerdict.status === "completed" && (
                <span className={cn("ml-1 text-xs font-bold", runPassed === runVerdict.metrics?.totalTests ? "text-success" : "text-destructive")}>
                  {runPassed}/{runVerdict.metrics?.totalTests}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="submit" className="h-7 px-2.5 text-xs data-[state=active]:bg-muted data-[state=active]:text-foreground rounded">
              <Send size={11} className="mr-1" />Submission
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === "cases" && testResults.length > 0 && (
          <Badge variant={allPassed ? "outline" : "secondary"}
            className={cn("text-xs h-5 px-1.5", allPassed && "border-success/50 text-success bg-success/10")}>
            {passed}/{totalTests}
          </Badge>
        )}
      </div>

      <div role="region" aria-label="Results" tabIndex={0} className="flex-1 overflow-y-auto p-3">
        {renderBody()}
      </div>
      <ImageLightbox image={enlarged} onClose={() => setEnlarged(null)} />
    </div>
  );
};

export default ResultsPanel;
