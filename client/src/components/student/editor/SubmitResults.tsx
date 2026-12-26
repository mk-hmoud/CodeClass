import { CheckCircle, Clock, Image as ImageIcon, XCircle } from "lucide-react";
import { safeImageUrl } from "@/lib/safeImageUrl";
import { cn } from "@/lib/utils";
import { JudgeVerdict } from "@/types/TestCase";

interface Props {
  verdict: JudgeVerdict;
  isImageProblem: boolean;
  onEnlarge: (image: string) => void;
}

/** How a submission did: each public test, and only the count of the private ones. */
const SubmitResults = ({ verdict, isImageProblem, onEnlarge }: Props) => {
  const metrics = verdict.metrics ?? {};
  const privPassed = metrics.privatePassedTests ?? 0;
  const privTotal = metrics.privateTestsTotal ?? 0;

  return (
    <div className="space-y-4">
      {typeof metrics.averageRuntime === "number" && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Clock size={12} />
          Avg runtime: <strong>{Math.round(metrics.averageRuntime)} ms</strong>
        </div>
      )}

      {/* Public tests */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Public Tests</p>
        <div className="space-y-1.5">
          {(verdict.testResults ?? []).filter((r) => r.isPublic).map((result, idx) => {
            const isImage = result.actual?.startsWith("data:image/");
            return (
              <div
                key={result.testCaseId ?? idx}
                className={cn(
                  "flex items-center gap-2 px-3 py-2 rounded-md border text-sm",
                  isImage
                    ? "bg-muted/40 border-border text-foreground"
                    : result.status === "passed"
                    ? "bg-success/5 border-success/30 text-success"
                    : "bg-destructive/5 border-destructive/30 text-destructive"
                )}
              >
                {isImage ? (
                  <button
                    type="button"
                    aria-label="Enlarge the picture"
                    onClick={() => onEnlarge(result.actual!)}
                    className="w-6 h-6 rounded border border-border overflow-hidden bg-checkerboard shrink-0 hover:ring-2 hover:ring-primary/50 transition-shadow"
                  >
                    <img src={safeImageUrl(result.actual)} alt="" className="w-full h-full object-cover" style={{ imageRendering: "pixelated" }} />
                  </button>
                ) : result.status === "passed" ? (
                  <CheckCircle size={14} />
                ) : (
                  <XCircle size={14} />
                )}
                <span>Test {idx + 1}</span>
                {isImage && <span className="text-xs text-muted-foreground">Awaiting review</span>}
                <span className="ml-auto text-xs opacity-70 flex items-center gap-1">
                  <Clock size={10} />{result.executionTime}ms
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Private tests */}
      {privTotal > 0 && (
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Private Tests</p>
          {isImageProblem ? (
            <div className="flex items-center gap-2 text-sm px-3 py-2 rounded-md bg-info/10 text-info">
              <ImageIcon size={14} />
              <span>{privTotal} private test case{privTotal === 1 ? "" : "s"} submitted for manual review</span>
            </div>
          ) : (
            <div className="rounded-md border border-border p-3 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Score</span>
                <span className={cn("font-semibold", privPassed === privTotal ? "text-success" : "text-warning")}>
                  {privPassed} / {privTotal}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className={cn("h-full rounded-full transition-all", privPassed === privTotal ? "bg-success" : "bg-warning")}
                  style={{ width: `${privTotal > 0 ? (privPassed / privTotal) * 100 : 0}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SubmitResults;
