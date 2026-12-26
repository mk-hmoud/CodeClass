import { Dispatch, SetStateAction, useRef, useState } from "react";
import { Download, Plus, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import AiTestCasesDialog from "./AiTestCasesDialog";
import TestCaseCard from "./TestCaseCard";
import { useAiEnabled, useSchemaLibraries } from "@/hooks/queries";
import { parseTestCaseFile, testCasesToJson } from "@/lib/testCaseIO";
import { appendRows, newRow, OutputKind, TestCaseRow } from "@/lib/testCaseRows";
import { downloadBlob } from "@/services/ExportService";

interface Props {
  rows: TestCaseRow[];
  setRows: Dispatch<SetStateAction<TestCaseRow[]>>;
  kind: OutputKind;
  showErrors: boolean;
  /** The title and description as they are now. */
  getProblem: () => { title: string; description: string };
}

/** The test cases of a standard problem. */
const TestCasesEditor = ({ rows, setRows, kind, showErrors, getProblem }: Props) => {
  const aiEnabled = useAiEnabled();
  const [aiOpen, setAiOpen] = useState(false);
  const schemaLibraries = useSchemaLibraries({ enabled: kind === "sql", failed: "Failed to load schema libraries" }).data ?? [];
  const importInputRef = useRef<HTMLInputElement>(null);

  const change = (id: number, next: Partial<TestCaseRow>) =>
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...next } : row)));

  const clone = (id: number) =>
    setRows((prev) => prev.flatMap((row) => (row.id === id ? [row, newRow({ ...row, collapsed: false })] : [row])));

  const remove = (id: number) => {
    if (rows.length === 1) {
      toast.error("At least one test case is required");
      return;
    }
    setRows((prev) => prev.filter((row) => row.id !== id));
  };

  const allCollapsed = rows.every((row) => row.collapsed);
  const toggleAllCollapsed = () =>
    setRows((prev) => prev.map((row) => ({ ...row, collapsed: !allCollapsed })));

  const importRows = async (file: File) => {
    try {
      const parsed = parseTestCaseFile(file.name, await file.text());
      setRows((prev) => appendRows(prev, parsed));
      toast.success(`Imported ${parsed.length} test case${parsed.length === 1 ? "" : "s"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read that file");
    }
  };

  const exportRows = () => {
    const blob = new Blob([testCasesToJson(rows)], { type: "application/json" });
    const safe = (getProblem().title.trim() || "problem").replace(/[^a-z0-9]/gi, "_").toLowerCase();
    downloadBlob(blob, `${safe}_test_cases.json`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <Label>
          Test Cases <span className="text-destructive">*</span>
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            {rows.length} total
          </span>
        </Label>
        <div className="flex flex-wrap items-center gap-2">
          {rows.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={toggleAllCollapsed}
              className="text-xs text-muted-foreground"
            >
              {allCollapsed ? "Expand all" : "Collapse all"}
            </Button>
          )}
          {aiEnabled && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAiOpen(true)}
              className="flex items-center gap-1 text-primary"
              title="Suggest test cases with AI from the problem description"
            >
              <Sparkles size={14} />
              Suggest with AI
            </Button>
          )}
          <input
            ref={importInputRef}
            type="file"
            accept=".json,.csv,.tsv,.txt,application/json,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importRows(file);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => importInputRef.current?.click()}
            className="flex items-center gap-1 text-muted-foreground"
            title="Import test cases from a JSON or CSV/TSV file"
          >
            <Upload size={14} />
            Import
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={exportRows}
            className="flex items-center gap-1 text-muted-foreground"
            title="Export these test cases as JSON"
          >
            <Download size={14} />
            Export
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRows((prev) => [...prev, newRow()])}
            className="flex items-center gap-1"
          >
            <Plus size={14} />
            Add Test Case
          </Button>
        </div>
      </div>


      {rows.map((row, index) => (
        <TestCaseCard
          key={row.id}
          row={row}
          index={index}
          kind={kind}
          showErrors={showErrors}
          schemaLibraries={schemaLibraries}
          onChange={(next) => change(row.id, next)}
          onClone={() => clone(row.id)}
          onRemove={() => remove(row.id)}
        />
      ))}

      <AiTestCasesDialog
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        kind={kind}
        getProblem={getProblem}
        existingInputs={rows.map((row) => row.input.trim()).filter(Boolean)}
        onAdd={(chosen) => setRows((prev) => appendRows(prev, chosen))}
      />
    </div>
  );
};

export default TestCasesEditor;
