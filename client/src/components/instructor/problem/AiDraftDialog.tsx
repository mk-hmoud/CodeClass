import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { aiErrorMessage } from "@/lib/aiError";
import { OutputKind } from "@/lib/testCaseRows";
import { GeneratedProblemDraft, generateProblemDraft } from "@/services/ProblemService";

interface FormProps {
  kind: OutputKind;
  isSystems: boolean;
  /** Whether applying the draft writes over a title or description. */
  replaces: boolean;
  onApply: (draft: GeneratedProblemDraft) => void;
  onClose: () => void;
}

/** From a brief to a draft that the instructor can change before it fills the
 *  form. Lives inside the dialog, so every opening starts empty. */
const DraftForm = ({ kind, isSystems, replaces, onApply, onClose, loading, setLoading }: FormProps & {
  loading: boolean;
  setLoading: (loading: boolean) => void;
}) => {
  const [brief, setBrief] = useState("");
  const [withTests, setWithTests] = useState(true);
  const [draft, setDraft] = useState<GeneratedProblemDraft | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      setDraft(await generateProblemDraft({
        brief,
        outputType: kind,
        kind: isSystems ? "systems" : "standard",
        // Systems always returns files + tests; standard honours the checkbox.
        includeTestCases: isSystems || withTests,
        testCaseCount: 5,
      }));
    } catch (err) {
      setError(aiErrorMessage(err, "AI drafting isn't configured on the server yet."));
    } finally {
      setLoading(false);
    }
  };

  const handleApply = () => {
    if (!draft) return;
    onApply(draft);
    onClose();
  };

  return (
    <>
      <div className="space-y-4 py-2">
        <div>
          <Label htmlFor="ai-brief" className="text-sm">What should the problem be about?</Label>
          <Textarea
            id="ai-brief"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder={
              'e.g. "Given an array of integers and a target, return the indices of the two numbers that add up to the target. Read the target on the first line and the space-separated array on the second. Medium difficulty."'
            }
            className="mt-2 min-h-[120px]"
            disabled={loading}
          />
          <p className="text-xs text-muted-foreground mt-1">
            {isSystems
              ? "Drafts a C/systems problem: description, build command, files and tests."
              : `Uses the selected problem type (${kind}) to shape the input/output conventions.`}
          </p>
        </div>

        {!isSystems && (
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <Checkbox
              checked={withTests}
              onCheckedChange={(c) => setWithTests(c === true)}
              disabled={loading}
            />
            Also generate matching test cases
          </label>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        {draft && (
          <div className="space-y-3 rounded-lg border border-border p-3 bg-muted/20">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Draft — edit as needed</span>
            </div>
            <div>
              <Label htmlFor="ai-draft-title" className="text-xs">Title</Label>
              <Input
                id="ai-draft-title"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="ai-draft-desc" className="text-xs">Description</Label>
              <Textarea
                id="ai-draft-desc"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                className="mt-1 min-h-[240px] font-mono text-xs"
              />
            </div>
            {!isSystems && draft.testCases && draft.testCases.length > 0 && (
              <div>
                <span className="text-xs font-medium text-muted-foreground">
                  {draft.testCases.length} test case{draft.testCases.length === 1 ? "" : "s"} (added on apply — review in the form)
                </span>
                <div className="mt-1 space-y-1 max-h-40 overflow-y-auto">
                  {draft.testCases.map((t, i) => (
                    <div key={i} className="text-[11px] font-mono bg-background rounded px-2 py-1 border border-border/60">
                      <span className={t.isPublic ? "text-success" : "text-muted-foreground"}>
                        {t.isPublic ? "public" : "hidden"}
                      </span>{" "}
                      in: {(t.input || "∅").slice(0, 40)} → out: {(t.expectedOutput || "∅").slice(0, 40)}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isSystems && draft.systems && (
              <div className="text-xs text-muted-foreground space-y-0.5">
                <div><span className="font-medium text-foreground">Build:</span> <code>{draft.systems.buildCommand || "—"}</code></div>
                <div><span className="font-medium text-foreground">Run:</span> <code>{draft.systems.entrypoint || "—"}</code></div>
                <div>{draft.systems.files.length} file{draft.systems.files.length === 1 ? "" : "s"} · {draft.systems.testCases.length} test{draft.systems.testCases.length === 1 ? "" : "s"} — populate the systems editor for review on apply.</div>
              </div>
            )}

            {replaces && (
              <p className="text-xs text-amber-600 dark:text-amber-500">
                Applying will replace the title and description already in the form{isSystems ? ", and the systems build/files/tests" : ""}.
              </p>
            )}
          </div>
        )}
      </div>

      <DialogFooter className="gap-2">
        {draft ? (
          <>
            <Button type="button" variant="outline" onClick={handleGenerate} disabled={loading}>
              {loading ? "Regenerating…" : "Regenerate"}
            </Button>
            <Button type="button" onClick={handleApply} disabled={!draft.title.trim() || !draft.description.trim()}>
              Apply to form
            </Button>
          </>
        ) : (
          <Button type="button" onClick={handleGenerate} disabled={loading || !brief.trim()}>
            {loading ? "Generating…" : "Generate"}
          </Button>
        )}
      </DialogFooter>
    </>
  );
};

const AiDraftDialog = ({ open, ...form }: FormProps & { open: boolean }) => {
  const [loading, setLoading] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !loading && form.onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles size={16} className="text-primary" />
            Draft a problem with AI
          </DialogTitle>
          <DialogDescription>
            Explain the problem you want in plain language. The AI drafts a title and a
            structured description — review and edit before applying; nothing is saved
            until you create the problem.
          </DialogDescription>
        </DialogHeader>
        <DraftForm {...form} loading={loading} setLoading={setLoading} />
      </DialogContent>
    </Dialog>
  );
};

export default AiDraftDialog;
