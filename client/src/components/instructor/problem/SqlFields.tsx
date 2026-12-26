import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { setupSqlOf, TestCaseRow } from "@/lib/testCaseRows";
import { SchemaLibrary } from "@/types/SchemaLibrary";

interface FieldProps {
  row: TestCaseRow;
  index: number;
  schemaLibraries: SchemaLibrary[];
  onChange: (next: Partial<TestCaseRow>) => void;
}

/** The input of a test case. For SQL it is the setup: either a reusable,
 *  instructor-managed schema library (a live reference, so edits to the library
 *  apply to every test case using it) or SQL written here. */
export const SetupField = ({ row, index, isSql, schemaLibraries, onChange }: FieldProps & { isSql: boolean }) => (
  <div>
    <Label htmlFor={`input-${index}`}>
      {isSql ? "Setup SQL (schema + seed data)" : "Input"}
    </Label>

    {isSql && (
      <RadioGroup
        value={row.setupSource}
        onValueChange={(value) =>
          onChange(value === "library"
            ? { setupSource: "library", input: "" }
            : { setupSource: "oneoff", schemaLibraryId: null })
        }
        className="mt-1 mb-2 flex items-center gap-4"
      >
        <div className="flex items-center gap-1.5">
          <RadioGroupItem value="library" id={`source-library-${index}`} />
          <Label htmlFor={`source-library-${index}`} className="text-xs font-normal cursor-pointer">
            Use a schema library
          </Label>
        </div>
        <div className="flex items-center gap-1.5">
          <RadioGroupItem value="oneoff" id={`source-oneoff-${index}`} />
          <Label htmlFor={`source-oneoff-${index}`} className="text-xs font-normal cursor-pointer">
            Write one-off SQL
          </Label>
        </div>
      </RadioGroup>
    )}

    {isSql && row.setupSource === "library" ? (
      <>
        <Select
          value={row.schemaLibraryId ? String(row.schemaLibraryId) : undefined}
          onValueChange={(value) => onChange({ schemaLibraryId: Number(value) })}
        >
          <SelectTrigger aria-label="Schema library" className="mt-1">
            <SelectValue placeholder="Select a schema library" />
          </SelectTrigger>
          <SelectContent>
            {schemaLibraries.map((library) => (
              <SelectItem
                key={library.schemaLibraryId}
                value={String(library.schemaLibraryId)}
              >
                {library.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {schemaLibraries.length === 0 && (
          <p className="text-muted-foreground text-xs mt-1">
            No schema libraries yet — create one from the
            instructor dashboard's "Schema Libraries" tab, or
            switch to "Write one-off SQL".
          </p>
        )}
        {row.schemaLibraryId && (
          <pre className="mt-2 text-xs bg-background p-2 rounded-md max-h-32 overflow-auto whitespace-pre-wrap">
            {setupSqlOf(row, schemaLibraries)}
          </pre>
        )}
      </>
    ) : (
      <Textarea
        id={`input-${index}`}
        value={row.input}
        onChange={(e) => onChange({ input: e.target.value })}
        placeholder={
          isSql
            ? "CREATE TABLE students(name TEXT, age INT);\nINSERT INTO students VALUES ('Ana', 22), ('Bo', 19);"
            : "Input for this test case"
        }
        className="mt-1 min-h-[80px] font-mono text-sm"
      />
    )}
  </div>
);

interface ReferenceQueryProps extends Pick<FieldProps, "row" | "index" | "onChange"> {
  isRunning: boolean;
  onGenerate: () => void;
}

export const ReferenceQuery = ({ row, index, onChange, isRunning, onGenerate }: ReferenceQueryProps) => (
  <div className="mt-4 rounded-md border border-dashed border-border p-3">
    <Label htmlFor={`refquery-${index}`} className="text-sm">
      Reference query{" "}
      <span className="text-muted-foreground font-normal">
        (used only to generate expected output — not saved)
      </span>
    </Label>
    <Textarea
      id={`refquery-${index}`}
      value={row.refQuery}
      onChange={(e) => onChange({ refQuery: e.target.value })}
      placeholder="SELECT name FROM students WHERE age > 20;"
      className="mt-1 min-h-[60px] font-mono text-sm"
    />
    <Button
      type="button"
      variant="secondary"
      size="sm"
      className="mt-2"
      disabled={isRunning}
      onClick={onGenerate}
    >
      {isRunning ? "Running…" : "Generate Expected Output"}
    </Button>
    <p className="text-muted-foreground text-xs mt-1">
      Runs your query against the setup SQL in the real SQL
      sandbox and fills in the canonical result above — the
      exact same comparison students' submissions go through.
    </p>
  </div>
);
