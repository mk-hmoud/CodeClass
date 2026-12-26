import { ChevronRight, Copy, Trash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ReferenceQuery, SetupField } from "./SqlFields";
import { useReferenceQuery } from "./useReferenceQuery";
import { OutputKind, TestCaseRow } from "@/lib/testCaseRows";
import { SchemaLibrary } from "@/types/SchemaLibrary";

/** The line that stands for a collapsed test case. */
const previewOf = (row: TestCaseRow, kind: OutputKind): string => {
  const firstLine = (s: string) => s.split("\n")[0].slice(0, 48);
  const inp = firstLine(row.input);
  if (kind === "image") return inp || "(image problem)";
  const out = firstLine(row.expectedOutput);
  if (!inp && !out) return "(empty)";
  return `${inp || "∅"} → ${out || "∅"}`;
};

interface Props {
  row: TestCaseRow;
  index: number;
  kind: OutputKind;
  /** Whether to say what is missing: after the first try to save. */
  showErrors: boolean;
  schemaLibraries: SchemaLibrary[];
  onChange: (next: Partial<TestCaseRow>) => void;
  onClone: () => void;
  onRemove: () => void;
}

const TestCaseCard = ({ row, index, kind, showErrors, schemaLibraries, onChange, onClone, onRemove }: Props) => {
  const isSql = kind === "sql";
  const { isRunning, generate } = useReferenceQuery(row, schemaLibraries, onChange);

  return (
    <Card className="bg-card border-border">
      <CardContent className="p-4">
        <div className="flex justify-between items-start gap-2 mb-4">
          <button
            type="button"
            onClick={() => onChange({ collapsed: !row.collapsed })}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            <ChevronRight
              size={16}
              className={`shrink-0 text-muted-foreground transition-transform ${
                row.collapsed ? "" : "rotate-90"
              }`}
            />
            <h3 className="shrink-0 text-sm font-semibold text-muted-foreground">
              Test Case #{index + 1}
            </h3>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                row.isPublic
                  ? "bg-success/10 text-success"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {row.isPublic ? "Public" : "Hidden"}
            </span>
            {row.collapsed && (
              <span className="truncate font-mono text-xs text-muted-foreground/80">
                {previewOf(row, kind)}
              </span>
            )}
          </button>
          <div className="flex items-center gap-0.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClone}
              className="h-8 w-8 p-0 text-muted-foreground"
              title="Duplicate this test case"
              aria-label={`Duplicate test case ${index + 1}`}
            >
              <Copy size={14} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRemove}
              className="h-8 w-8 p-0 text-destructive"
              title="Remove this test case"
              aria-label={`Remove test case ${index + 1}`}
            >
              <Trash size={14} />
            </Button>
          </div>
        </div>

        {!row.collapsed && (
          <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SetupField row={row} index={index} isSql={isSql} schemaLibraries={schemaLibraries} onChange={onChange} />
            <div>
              <Label htmlFor={`expected-${index}`}>
                {isSql ? "Expected Result (canonical)" : "Expected Output"}{" "}
                {kind !== "image" && (
                  <span className="text-destructive">*</span>
                )}
              </Label>
              <Textarea
                id={`expected-${index}`}
                value={row.expectedOutput}
                onChange={(e) => onChange({ expectedOutput: e.target.value })}
                placeholder={
                  kind === "image"
                    ? "Not used for image problems — graded manually"
                    : isSql
                    ? "Generate this from a reference query below, rather than typing it by hand"
                    : "Expected output for this test case"
                }
                disabled={kind === "image"}
                className="mt-1 min-h-[80px] font-mono text-sm"
              />
              {showErrors && kind !== "image" && !row.expectedOutput.trim() && (
                <p data-form-error="" className="text-destructive text-sm mt-1">
                  Expected output is required
                </p>
              )}
            </div>
          </div>

          {isSql && <ReferenceQuery row={row} index={index} onChange={onChange} isRunning={isRunning} onGenerate={generate} />}
          <div className="mt-4 flex items-center gap-2">
            <Checkbox
              id={`public-${index}`}
              checked={row.isPublic}
              onCheckedChange={(checked) => onChange({ isPublic: checked === true })}
            />
            <Label
              htmlFor={`public-${index}`}
              className="text-sm cursor-pointer"
            >
              Make this test case visible to students
            </Label>
          </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default TestCaseCard;
