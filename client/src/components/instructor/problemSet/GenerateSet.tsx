import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Kind, ProblemDraft, SetRequest, toDraft } from "./drafts";
import { apiErrorMessage } from "@/lib/apiError";
import { generateProblemSet } from "@/services/ProblemService";

interface Props {
  request: SetRequest;
  onChange: (next: Partial<SetRequest>) => void;
  onDrafted: (drafts: ProblemDraft[]) => void;
}

/** Asks the AI for a set of problems. */
const GenerateSet = ({ request, onChange, onDrafted }: Props) => {
  const [generating, setGenerating] = useState(false);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const { brief, count, kind, outputType } = request;
      const result = await generateProblemSet({ brief, count, kind, outputType: kind === "standard" ? outputType : undefined });
      if (result.length === 0) { toast.error("The AI didn't return a usable set. Try again."); return; }
      onDrafted(result.map((d) => toDraft(d, kind)));
      toast.success(`Drafted ${result.length} problem${result.length === 1 ? "" : "s"} — review and edit before saving.`);
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to draft the set."));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <>
      <div>
        <Label htmlFor="set-brief" className="text-sm">What should the set be about?</Label>
        <Textarea
          id="set-brief"
          value={request.brief}
          onChange={(e) => onChange({ brief: e.target.value })}
          disabled={generating}
          className="mt-1.5 min-h-[140px]"
          placeholder="e.g. A pointers ladder in C: start with dereferencing, then pointer arithmetic, swap via pointers, dynamic arrays, and finish with a double-pointer linked-list insert."
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <Label className="text-sm">How many</Label>
          <Select value={String(request.count)} onValueChange={(v) => onChange({ count: Number(v) })}>
            <SelectTrigger aria-label="How many" className="mt-1.5"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <SelectItem key={n} value={String(n)}>{n} problems</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-sm">Kind</Label>
          <Select value={request.kind} onValueChange={(v) => onChange({ kind: v as Kind })}>
            <SelectTrigger aria-label="Kind" className="mt-1.5"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="standard">Standard</SelectItem>
              <SelectItem value="systems">Systems (C)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {request.kind === "standard" && (
          <div>
            <Label className="text-sm">Output</Label>
            <Select value={request.outputType} onValueChange={(v) => onChange({ outputType: v as SetRequest["outputType"] })}>
              <SelectTrigger aria-label="Output" className="mt-1.5"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="text">Text (stdout)</SelectItem>
                <SelectItem value="sql">SQL</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <Button onClick={handleGenerate} disabled={generating || !request.brief.trim()} className="gap-2 w-full">
        {generating ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
        {generating ? `Drafting ${request.count} problems…` : "Generate set"}
      </Button>
      {generating && (
        <p className="text-xs text-muted-foreground text-center">
          Planning the ladder, then writing each problem — this can take a moment.
        </p>
      )}
    </>
  );
};

export default GenerateSet;
