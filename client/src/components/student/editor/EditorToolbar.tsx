import { Loader2, Play, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useJudge } from "./useJudge";
import { SHORTCUTS } from "@/lib/shortcuts";
import { LANGUAGE_LABELS } from "@/lib/assignmentUtils";

interface Props {
  isSystems: boolean;
  languages: string[];
  language: string;
  onLanguageChange: (language: string) => void;
  onReset: () => void;
  judge: Pick<ReturnType<typeof useJudge>, "isRunning" | "isSubmitting" | "isWorking">;
  /** Off when no attempts are left. */
  canSubmit: boolean;
  onRun: () => void;
  onSubmit: () => void;
}

const EditorToolbar = ({ isSystems, languages, language, onLanguageChange, onReset, judge, canSubmit, onRun, onSubmit }: Props) => {
  const { isRunning, isSubmitting, isWorking } = judge;
  return (
    <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-border bg-background shrink-0">
      {isSystems ? (
        <span className="text-xs font-medium text-muted-foreground px-1">Systems · C</span>
      ) : (
        <Select value={language} onValueChange={onLanguageChange}>
          <SelectTrigger aria-label="Language" className="h-7 w-36 text-xs border-border">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {languages.map((lang) => (
              <SelectItem key={lang} value={lang} className="text-xs">
                {LANGUAGE_LABELS[lang] ?? lang}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={onReset} aria-label={isSystems ? "Reset file" : "Reset code"}>
            <RotateCcw size={13} />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{isSystems ? "Reset this file to its starter code" : "Reset to default code"}</TooltipContent>
      </Tooltip>

      <div className="flex-1" />

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-3 text-xs gap-1.5 border-border"
            onClick={onRun}
            disabled={isWorking}
          >
            {isRunning
              ? <Loader2 size={12} className="animate-spin" />
              : <Play size={12} className="text-success" />}
            Run
          </Button>
        </TooltipTrigger>
        <TooltipContent>Run code{!isSystems && <kbd className="ml-1 text-xs bg-muted px-1 rounded">{SHORTCUTS.run}</kbd>}</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="sm"
            className="h-7 px-3 text-xs gap-1.5"
            onClick={onSubmit}
            disabled={isWorking || !canSubmit}
          >
            {isSubmitting
              ? <Loader2 size={12} className="animate-spin" />
              : <Send size={12} />}
            Submit
          </Button>
        </TooltipTrigger>
        <TooltipContent>Submit{!isSystems && <kbd className="ml-1 text-xs bg-muted px-1 rounded">{SHORTCUTS.submit}</kbd>}</TooltipContent>
      </Tooltip>
    </div>
  );
};

export default EditorToolbar;
