import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Sparkles, Upload, Wand2 } from "lucide-react";
import BackButton from "@/components/BackButton";
import { ProblemDraft, SetRequest } from "@/components/instructor/problemSet/drafts";
import GenerateSet from "@/components/instructor/problemSet/GenerateSet";
import ImportSet from "@/components/instructor/problemSet/ImportSet";
import ReviewSet, { SavedProblem } from "@/components/instructor/problemSet/ReviewSet";
import SavedSet from "@/components/instructor/problemSet/SavedSet";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { cn } from "@/lib/utils";
import { usePageTitle } from "@/hooks/usePageTitle";

/** From a theme or a file to a set of problems: get them, review them, saved. */
const ProblemSetCreation: React.FC = () => {
  usePageTitle("Draft a problem set");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [phase, setPhase] = useState<"form" | "review" | "done">("form");
  const [mode, setMode] = useState<"ai" | "import">(
    searchParams.get("mode") === "import" ? "import" : "ai"
  );
  // Kept here, so that going back from the review finds them again.
  const [request, setRequest] = useState<SetRequest>({ brief: "", count: 5, kind: "standard", outputType: "text" });
  const [importText, setImportText] = useState("");

  const [drafts, setDrafts] = useState<ProblemDraft[]>([]);
  const [saved, setSaved] = useState<SavedProblem[]>([]);

  const guard = useLeaveGuard(phase === "review" || (phase === "form" && !!(request.brief.trim() || importText.trim())));

  const changeRequest = (next: Partial<SetRequest>) => setRequest((prev) => ({ ...prev, ...next }));

  const review = (next: ProblemDraft[]) => {
    setSaved([]);
    setDrafts(next);
    setPhase("review");
  };

  return (
    <div className="flex-1 flex flex-col">
      <div className="border-b border-border bg-gradient-to-br from-background via-background to-muted/30">
        <div className="max-w-6xl mx-auto px-6 py-6">
          <BackButton onClick={() => navigate("/instructor/dashboard")} className="mb-5">
            Back to Dashboard
          </BackButton>
          <div className="flex items-center gap-2">
            <Wand2 size={20} className="text-primary" />
            <h1 className="text-2xl font-bold">Draft a problem set</h1>
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            Describe a theme once; the AI drafts a ladder of small problems. Review and edit each, then save them all.
          </p>
        </div>
      </div>

      {phase === "form" && (
        <div className="max-w-2xl mx-auto w-full px-6 py-8 space-y-5">
          {/* Mode toggle: generate with AI, or import a file the instructor
              authored themselves (by hand or with their own LLM). */}
          <div className="inline-flex rounded-lg border border-border p-0.5 bg-muted/40">
            <button
              type="button"
              onClick={() => setMode("ai")}
              className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors",
                mode === "ai" ? "bg-background shadow-sm font-medium" : "text-muted-foreground hover:text-foreground")}
            >
              <Sparkles size={14} /> Generate with AI
            </button>
            <button
              type="button"
              onClick={() => setMode("import")}
              className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors",
                mode === "import" ? "bg-background shadow-sm font-medium" : "text-muted-foreground hover:text-foreground")}
            >
              <Upload size={14} /> Import JSON
            </button>
          </div>

          {mode === "import" ? (
            <ImportSet
              text={importText}
              onTextChange={setImportText}
              onLoaded={(loaded, of) => { changeRequest(of); review(loaded); }}
            />
          ) : (
            <GenerateSet request={request} onChange={changeRequest} onDrafted={(drafted) => { setMode("ai"); review(drafted); }} />
          )}
        </div>
      )}

      {phase === "review" && (
        <ReviewSet
          drafts={drafts}
          setDrafts={setDrafts}
          kind={request.kind}
          outputType={request.outputType}
          request={mode === "ai" ? request : undefined}
          savedCount={saved.length}
          onSaved={(problem) => setSaved((prev) => [...prev, problem])}
          onAllSaved={() => setPhase("done")}
          onBack={() => setPhase("form")}
        />
      )}

      {phase === "done" && (
        <SavedSet
          problems={saved}
          onStartOver={() => { setDrafts([]); changeRequest({ brief: "" }); setImportText(""); setPhase("form"); }}
        />
      )}
      {guard.dialog}
    </div>
  );
};

export default ProblemSetCreation;
