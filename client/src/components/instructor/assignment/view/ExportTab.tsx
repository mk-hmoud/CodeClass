import { useState } from "react";
import { Download, FolderArchive } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiErrorMessage } from "@/lib/apiError";
import { exportAndDownloadAssignment, exportAndDownloadSubmissionsAsZip } from "@/services/ExportService";

const FORMATS = [
  { id: "excel", label: "Excel (.xlsx)" },
  { id: "csv", label: "CSV" },
  { id: "pdf", label: "PDF" },
  { id: "json", label: "JSON" },
  { id: "xml", label: "XML" },
] as const;
type Format = (typeof FORMATS)[number]["id"];

// The ids are the server's names for the columns.
const COLUMNS = [
  { id: "name", label: "Name" },
  { id: "email", label: "Email" },
  { id: "score", label: "Score" },
  { id: "feedback", label: "Feedback" },
  { id: "timestamp", label: "Submitted at" },
  { id: "studentId", label: "Database ID" },
];
const USUAL = ["name", "email", "score", "feedback", "timestamp"];

/** Downloads the grades as a table, or everything the students handed in. */
const ExportTab = ({ assignment: { assignmentId, title }, count }: {
  assignment: { assignmentId: number; title: string };
  /** How many submissions there are. */
  count: number;
}) => {
  const [format, setFormat] = useState<Format>("excel");
  const [columns, setColumns] = useState(USUAL);
  const [busy, setBusy] = useState(false);

  const download = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      toast.success("Your download has started");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Export failed. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  if (count === 0) {
    return <p className="py-12 text-center text-sm text-muted-foreground">There is nothing to export until a student submits.</p>;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Grades</CardTitle>
          <CardDescription>One row for each of the {count} submission{count === 1 ? "" : "s"}.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="export-format">File type</Label>
            <Select value={format} onValueChange={(value) => setFormat(value as Format)}>
              <SelectTrigger id="export-format"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FORMATS.map((f) => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <fieldset>
            <legend className="text-sm font-medium mb-2">Columns</legend>
            <div className="grid grid-cols-2 gap-3">
              {COLUMNS.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer">
                  <Checkbox
                    checked={columns.includes(c.id)}
                    onCheckedChange={(on) => setColumns((old) => (on === true ? [...old, c.id] : old.filter((id) => id !== c.id)))}
                  />
                  {c.label}
                </label>
              ))}
            </div>
          </fieldset>
          <Button
            className="w-full gap-2"
            disabled={busy || columns.length === 0}
            onClick={() => void download(() => exportAndDownloadAssignment(assignmentId, title, {
              format,
              includeFields: COLUMNS.map((c) => c.id).filter((id) => columns.includes(id)),
            }))}
          >
            <Download size={16} />Download grades
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Submitted code</CardTitle>
          <CardDescription>Every student's files in one ZIP.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" className="w-full gap-2" disabled={busy} onClick={() => void download(() => exportAndDownloadSubmissionsAsZip(assignmentId, title))}>
            <FolderArchive size={16} />Download all code
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default ExportTab;
