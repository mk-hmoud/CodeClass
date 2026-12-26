import { useState } from "react";
import { ChevronRight, Copy, Download, FileJson, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ProblemDraft, SetRequest, toDraft } from "./drafts";
import { IMPORT_LLM_PROMPT, IMPORT_TEMPLATE, parseProblemImport } from "@/lib/problemImport";
import { cn } from "@/lib/utils";
import { downloadBlob } from "@/services/ExportService";

interface Props {
  text: string;
  onTextChange: (text: string) => void;
  onLoaded: (drafts: ProblemDraft[], of: Pick<SetRequest, "kind" | "outputType">) => void;
}

/** Loads problems the instructor wrote, by hand or with their own LLM. */
const ImportSet = ({ text, onTextChange, onLoaded }: Props) => {
  const [showFormat, setShowFormat] = useState(false);

  const handleFile = async (file: File) => {
    try {
      onTextChange(await file.text());
      toast.success(`Loaded ${file.name} — press "Load problems" to review.`);
    } catch {
      toast.error("Couldn't read that file.");
    }
  };

  const handleImport = () => {
    const result = parseProblemImport(text);
    if ("error" in result) { toast.error(result.error); return; }
    const { problems, kind, outputType } = result;
    onLoaded(problems.map((d) => toDraft(d, kind)), { kind, outputType });
    toast.success(`Loaded ${problems.length} problem${problems.length === 1 ? "" : "s"} — review and edit before saving.`);
  };

  const copy = (value: string, label: string) => {
    navigator.clipboard?.writeText(value).then(
      () => toast.success(`${label} copied`),
      () => toast.error("Couldn't copy")
    );
  };

  const downloadTemplate = () =>
    downloadBlob(new Blob([IMPORT_TEMPLATE], { type: "application/json" }), "codeclass-problems-template.json");

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between">
          <Label className="text-sm">Paste JSON, or upload a file</Label>
          <label className="inline-flex items-center gap-1.5 text-xs text-primary cursor-pointer hover:underline">
            <Upload size={13} /> Upload .json
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); e.target.value = ""; }}
            />
          </label>
        </div>
        <Textarea
          aria-label="Problem set as JSON"
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          className="mt-1.5 min-h-[220px] font-mono text-xs"
          placeholder='{ "problems": [ { "title": "...", "description": "...", "testCases": [...] } ] }'
        />
      </div>

      <div className="rounded-lg border border-border">
        <button
          type="button"
          onClick={() => setShowFormat((s) => !s)}
          className="w-full flex items-center justify-between px-4 py-2.5 text-sm"
        >
          <span className="flex items-center gap-2"><FileJson size={14} /> Format &amp; example</span>
          <ChevronRight size={15} className={cn("transition-transform", showFormat && "rotate-90")} />
        </button>
        {showFormat && (
          <div className="border-t border-border p-4 space-y-3">
            <p className="text-xs text-muted-foreground">
              A file is an array of problems (or <code>{"{ \"problems\": [...] }"}</code>). All problems must be the
              same kind. Standard uses <code>testCases</code> (stdin → expected stdout); systems uses a
              <code> systems</code> object. The shape matches what the AI drafter produces.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => copy(IMPORT_TEMPLATE, "Example")}>
                <Copy size={13} /> Copy example
              </Button>
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => copy(IMPORT_LLM_PROMPT, "LLM prompt")}>
                <Copy size={13} /> Copy LLM prompt
              </Button>
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={downloadTemplate}>
                <Download size={13} /> Download template
              </Button>
            </div>
            <pre className="bg-muted/50 border border-border rounded-md p-3 text-[11px] font-mono overflow-x-auto max-h-56">
              {IMPORT_TEMPLATE}
            </pre>
          </div>
        )}
      </div>

      <Button onClick={handleImport} disabled={!text.trim()} className="gap-2 w-full">
        <Upload size={16} /> Load problems
      </Button>
    </div>
  );
};

export default ImportSet;
