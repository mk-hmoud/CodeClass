import { useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { aiErrorMessage } from "@/lib/aiError";
import { OutputKind } from "@/lib/testCaseRows";
import { SuggestedTestCase, suggestTestCases } from "@/services/ProblemService";

interface FormProps {
  kind: OutputKind;
  getProblem: () => { title: string; description: string };
  /** What is there already, so the AI does not repeat it. */
  existingInputs: string[];
  onAdd: (chosen: SuggestedTestCase[]) => void;
  onClose: () => void;
}

/** The instructor picks which suggestions to add, since expected outputs from
 *  the AI can be wrong. Lives inside the dialog, so every opening starts empty. */
const Suggestions = ({ kind, getProblem, existingInputs, onAdd, onClose }: FormProps) => {
  const [loading, setLoading] = useState(false);
  const [count, setCount] = useState(5);
  const [suggestions, setSuggestions] = useState<(SuggestedTestCase & { selected: boolean })[]>([]);
  const [error, setError] = useState<string | null>(null);
  const chosen = suggestions.filter((s) => s.selected);

  const handleGenerate = async () => {
    const { title, description } = getProblem();
    if (!title.trim() || !description.trim()) {
      setError("Add a problem title and description first — the AI works from them.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await suggestTestCases({ title, description, outputType: kind, count, existingInputs });
      if (result.length === 0) {
        setError("The AI didn't return any usable test cases. Try again, or add detail to the description.");
      }
      setSuggestions(result.map((s) => ({ ...s, selected: true })));
    } catch (err) {
      setError(aiErrorMessage(err, "AI suggestions aren't configured on the server yet."));
    } finally {
      setLoading(false);
    }
  };

  const toggle = (index: number) =>
    setSuggestions((prev) => prev.map((s, i) => (i === index ? { ...s, selected: !s.selected } : s)));

  const handleAdd = () => {
    onAdd(chosen);
    toast.success(`Added ${chosen.length} AI-suggested test case${chosen.length === 1 ? "" : "s"} — review before saving`);
    onClose();
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <Label htmlFor="ai-count" className="text-sm">
          How many
        </Label>
        <Input
          id="ai-count"
          type="number"
          min={1}
          max={12}
          value={count}
          onChange={(e) =>
            setCount(Math.min(12, Math.max(1, Number(e.target.value) || 1)))
          }
          className="w-20"
        />
        <Button
          type="button"
          size="sm"
          onClick={handleGenerate}
          disabled={loading}
          className="gap-1.5"
        >
          <Sparkles size={14} />
          {loading
            ? "Generating…"
            : suggestions.length
            ? "Regenerate"
            : "Generate"}
        </Button>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {suggestions.length > 0 && (
        <div className="max-h-[50vh] space-y-2 overflow-auto pr-1">
          {suggestions.map((s, i) => (
            <div
              key={i}
              className={`rounded-md border p-3 ${
                s.selected ? "border-primary/50 bg-primary/5" : "border-border"
              }`}
            >
              <div className="flex items-start gap-2">
                <Checkbox
                  id={`ai-${i}`}
                  checked={s.selected}
                  onCheckedChange={() => toggle(i)}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    {s.rationale && (
                      <span className="text-xs font-medium text-foreground">
                        {s.rationale}
                      </span>
                    )}
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        s.isPublic
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {s.isPublic ? "Public" : "Hidden"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Input
                      </p>
                      <pre className="mt-0.5 max-h-24 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-1.5 font-mono text-xs">
                        {s.input || "∅"}
                      </pre>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Expected
                      </p>
                      <pre className="mt-0.5 max-h-24 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-1.5 font-mono text-xs">
                        {s.expectedOutput || "∅"}
                      </pre>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          onClick={handleAdd}
          disabled={chosen.length === 0}
        >
          Add selected ({chosen.length})
        </Button>
      </DialogFooter>
    </>
  );
};

const AiTestCasesDialog = ({ open, ...form }: FormProps & { open: boolean }) => (
  <Dialog open={open} onOpenChange={(next) => !next && form.onClose()}>
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Sparkles size={16} className="text-primary" />
          Suggest test cases with AI
        </DialogTitle>
        <DialogDescription>
          Generated from the problem title and description. Pick the ones to
          add — expected outputs are AI-generated and may be wrong, so review
          them before saving.
        </DialogDescription>
      </DialogHeader>
      <Suggestions {...form} />
    </DialogContent>
  </Dialog>
);

export default AiTestCasesDialog;
