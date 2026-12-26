import { AlertTriangle, CheckCircle, Clock, Image as ImageIcon, Terminal, XCircle, ZoomIn } from "lucide-react";
import { safeImageUrl } from "@/lib/safeImageUrl";
import { cn } from "@/lib/utils";
import { TestCase, TestResult } from "@/types/TestCase";

const MonoBlock = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("bg-muted/60 border border-border rounded-md px-3 py-2 font-mono text-sm whitespace-pre-wrap break-all", className)}>
    {children}
  </div>
);

interface Props {
  testCases: TestCase[];
  /** Empty before the first run. */
  testResults: TestResult[];
  activeId?: number;
  onSelect: (testCaseId?: number) => void;
  isImageProblem: boolean;
  onEnlarge: (image: string) => void;
}

/** The public test cases one by one: input, output and expected output. */
const CaseResults = ({ testCases, testResults, activeId, onSelect, isImageProblem, onEnlarge }: Props) => {
  const activeCase = testCases.find((tc) => tc.testCaseId === activeId);
  const activeResult = testResults.find((r) => r.testCaseId === activeId);

  return (
    <div className="space-y-3">
      {/* Test case selector pills */}
      <div className="flex flex-wrap gap-1.5">
        {testCases.map((tc, idx) => {
          const result = testResults.find((r) => r.testCaseId === tc.testCaseId);
          const isActive = activeId === tc.testCaseId;
          const isImage = result?.actual?.startsWith("data:image/");
          const passed = !isImage && result?.status === "passed";
          const failed = !isImage && result && result.status !== "passed";

          return (
            <button
              key={tc.testCaseId}
              onClick={() => onSelect(tc.testCaseId)}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-all",
                isActive
                  ? "bg-primary text-primary-foreground border-primary"
                  : isImage
                  ? "bg-info/10 border-info/40 text-info hover:bg-info/20"
                  : passed
                  ? "bg-success/10 border-success/40 text-success hover:bg-success/20"
                  : failed
                  ? "bg-destructive/10 border-destructive/40 text-destructive hover:bg-destructive/20"
                  : "bg-muted border-border text-muted-foreground hover:bg-muted/80"
              )}
            >
              {passed && <CheckCircle size={10} />}
              {failed && <XCircle size={10} />}
              {!result && <div className="w-2 h-2 rounded-full border border-current opacity-50" />}
              Case {idx + 1}
            </button>
          );
        })}
      </div>

      {activeCase && (
        <div className="space-y-2.5">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Input</p>
            <MonoBlock>{(activeCase.stdin ?? activeCase.input) || <span className="opacity-40 italic">empty</span>}</MonoBlock>
          </div>

          {activeResult ? (
            <>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Output</p>
                  {activeResult.executionTime !== undefined && (
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                      <Clock size={10} />{activeResult.executionTime}ms
                    </span>
                  )}
                </div>
                {activeResult.actual?.startsWith("data:image/") ? (
                  <button
                    type="button"
                    onClick={() => onEnlarge(activeResult.actual!)}
                    className="group relative w-full border border-border rounded-md p-2 bg-checkerboard flex justify-center hover:border-primary/50 transition-colors"
                  >
                    <img
                      src={safeImageUrl(activeResult.actual)}
                      alt="Program output"
                      className="rounded"
                      style={{ minWidth: 120, minHeight: 120, maxWidth: "100%", imageRendering: "pixelated" }}
                    />
                    <span className="absolute inset-0 flex items-center justify-center bg-background/0 group-hover:bg-background/40 transition-colors rounded-md">
                      <ZoomIn size={20} className="text-foreground opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                    </span>
                  </button>
                ) : (
                  <MonoBlock className={cn(
                    activeResult.status === "passed" && "border-success/40 bg-success/5",
                    activeResult.status !== "passed" && activeResult.actual && "border-destructive/40 bg-destructive/5",
                  )}>
                    {activeResult.actual || (
                      <span className="text-muted-foreground italic">no output</span>
                    )}
                  </MonoBlock>
                )}
              </div>

              {activeResult.actual?.startsWith("data:image/") ? (
                <div className="flex items-center gap-2 text-sm px-3 py-2 rounded-md bg-info/10 text-info">
                  <ImageIcon size={14} />
                  <span className="font-medium">
                    {activeResult.status === "produced"
                      ? "Image produced"
                      : "No image produced"}
                  </span>
                </div>
              ) : (
                <>
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Expected</p>
                    <MonoBlock>{activeCase.expectedOutput}</MonoBlock>
                  </div>

                  {/* Verdict chip */}
                  <div className={cn(
                    "flex items-center gap-2 text-sm px-3 py-2 rounded-md",
                    activeResult.status === "passed"
                      ? "bg-success/10 text-success"
                      : "bg-destructive/10 text-destructive"
                  )}>
                    {activeResult.status === "passed"
                      ? <CheckCircle size={14} />
                      : <XCircle size={14} />}
                    <span className="font-medium">
                      {activeResult.status === "passed" ? "Accepted"
                        : activeResult.status === "timeout" ? "Time Limit Exceeded"
                        : activeResult.status === "runtime_error" ? "Runtime Error"
                        : "Wrong Answer"}
                    </span>
                  </div>
                </>
              )}

              {(activeResult.status === "runtime_error" || activeResult.status === "error") && activeResult.error && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
                  <p className="text-xs font-semibold text-destructive mb-1 flex items-center gap-1">
                    <AlertTriangle size={11} /> Error details
                  </p>
                  <p className="font-mono text-xs text-destructive/80 whitespace-pre-wrap">{activeResult.error}</p>
                </div>
              )}
            </>
          ) : isImageProblem ? (
            <p className="text-xs text-muted-foreground italic">
              Run your code to see the produced image here.
            </p>
          ) : (
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Expected</p>
              <MonoBlock>{activeCase.expectedOutput}</MonoBlock>
            </div>
          )}
        </div>
      )}

      {testCases.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
          <Terminal size={24} className="opacity-30" />
          <p className="text-sm">No public test cases</p>
        </div>
      )}
    </div>
  );
};

export default CaseResults;
