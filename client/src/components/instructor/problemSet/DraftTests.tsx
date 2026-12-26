import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TestDraft } from "./drafts";

interface Props {
  tests: TestDraft[];
  isSql: boolean;
  onChange: (tests: TestDraft[]) => void;
}

/** The test cases of one standard problem in the set. */
const DraftTests = ({ tests, isSql, onChange }: Props) => {
  const update = (index: number, next: Partial<TestDraft>) =>
    onChange(tests.map((t, i) => (i === index ? { ...t, ...next } : t)));

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <Label className="text-sm">Test cases</Label>
        <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => onChange([...tests, { input: "", expectedOutput: "", isPublic: false }])}>
          <Plus size={14} /> Add test
        </Button>
      </div>
      <p className="text-[11px] text-muted-foreground mb-2">
        AI-written expected outputs can be wrong — check each before saving.
      </p>
      <div className="space-y-3">
        {tests.map((t, idx) => (
          <div key={idx} className="border border-border rounded-md p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Test #{idx + 1}</span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <Checkbox checked={t.isPublic} onCheckedChange={(c) => update(idx, { isPublic: c === true })} /> Public
                </label>
                <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => onChange(tests.filter((_, i) => i !== idx))} aria-label={`Delete test ${idx + 1}`}>
                  <Trash2 size={13} className="text-destructive" />
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">{isSql ? "Setup SQL" : "Input (stdin)"}</Label>
                <Textarea aria-label={`${isSql ? "Setup SQL" : "Input"} of test ${idx + 1}`} value={t.input} onChange={(e) => update(idx, { input: e.target.value })} className="mt-1 font-mono text-xs min-h-[60px]" />
              </div>
              <div>
                <Label className="text-xs">Expected output</Label>
                <Textarea aria-label={`Expected output of test ${idx + 1}`} value={t.expectedOutput} onChange={(e) => update(idx, { expectedOutput: e.target.value })} className="mt-1 font-mono text-xs min-h-[60px]" />
              </div>
            </div>
          </div>
        ))}
        {tests.length === 0 && (
          <p className="text-xs text-muted-foreground italic">No test cases — add at least one before saving.</p>
        )}
      </div>
    </div>
  );
};

export default DraftTests;
