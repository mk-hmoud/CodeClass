import { ArrowLeft, CheckCheck, ChevronRight, FileCode, Loader2, Save } from "lucide-react";
import StudentIdentityBadge from "@/components/student/StudentIdentityBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SaveStatus } from "./useDraft";
import { cn } from "@/lib/utils";

/** null means unlimited. */
const AttemptsLeft = ({ count }: { count: number | null }) => {
  if (count === null) return null;
  return (
    <Badge
      variant="outline"
      className={cn("gap-1", count <= 2 && "border-warning text-warning bg-warning/10")}
    >
      <FileCode size={12} />
      {count} attempt{count !== 1 ? "s" : ""} left
    </Badge>
  );
};

const SaveState = ({ status }: { status: SaveStatus }) => {
  if (status === "saving") return <span className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 size={11} className="animate-spin" />Saving…</span>;
  if (status === "saved") return <span className="text-xs text-muted-foreground flex items-center gap-1"><CheckCheck size={11} className="text-success" />Saved</span>;
  return <span className="text-xs text-warning flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-warning" />Unsaved</span>;
};

interface Props {
  /** Shown before the title when the assignment has another name than the problem. */
  assignmentTitle: string;
  title: string;
  preview: boolean;
  remainingAttempts: number | null;
  saveStatus: SaveStatus;
  onSave: () => void;
  onBack: () => void;
}

const EditorHeader = ({ assignmentTitle, title, preview, remainingAttempts, saveStatus, onSave, onBack }: Props) => (
  <header className="shrink-0 flex items-center gap-3 px-3 py-2 border-b border-border bg-background">
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onBack} aria-label="Back to assignment">
          <ArrowLeft size={16} />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Back to assignment</TooltipContent>
    </Tooltip>

    <div className="flex items-center gap-2 min-w-0 flex-1">
      {assignmentTitle !== title && (
        <>
          <span className="hidden sm:inline text-sm text-muted-foreground truncate shrink-[2]">{assignmentTitle}</span>
          <ChevronRight size={14} className="hidden sm:inline text-muted-foreground shrink-0" />
        </>
      )}
      <h1 className="font-semibold text-sm truncate">{title}</h1>
      {preview && (
        <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-warning/15 text-warning border border-warning/40">
          PREVIEW
        </span>
      )}
    </div>

    <div className="flex items-center gap-2 shrink-0">
      <AttemptsLeft count={remainingAttempts} />
      <SaveState status={saveStatus} />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onSave} aria-label="Save draft">
            <Save size={14} />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Save draft</TooltipContent>
      </Tooltip>
      {!preview && <StudentIdentityBadge className="hidden sm:flex" />}
    </div>
  </header>
);

export default EditorHeader;
