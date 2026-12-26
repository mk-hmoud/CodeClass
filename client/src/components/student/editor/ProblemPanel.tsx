import { useState } from "react";
import { BookOpen } from "lucide-react";
import Markdown from "@/components/Markdown";
import { Badge } from "@/components/ui/badge";
import { LANGUAGE_LABELS } from "@/lib/assignmentUtils";
import { formatDayTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Assignment } from "@/types/Assignment";

/** What the student has to do, and the facts around it. */
const ProblemPanel = ({ assignment, remainingAttempts }: { assignment: Assignment; remainingAttempts: number | null }) => {
  const [tab, setTab] = useState<"description" | "details">("description");
  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex items-center gap-1 px-3 pt-2 pb-1 border-b border-border shrink-0">
        <button
          onClick={() => setTab("description")}
          className={cn("flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition-colors",
            tab === "description" ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          <BookOpen size={12} />Description
        </button>
        <button
          onClick={() => setTab("details")}
          className={cn("flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition-colors",
            tab === "details" ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          Details
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {tab === "description" ? (
          <div>
            {/* The editor shows the PROBLEM's own title + description
                (the assignment-level description lives on the outer
                assignment page). */}
            {assignment.problem?.title && (
              <h2 className="text-base font-semibold text-foreground mb-2">{assignment.problem.title}</h2>
            )}
            <Markdown>{assignment.problem?.description}</Markdown>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            {assignment.dueDate && (
              <div className="flex items-center justify-between py-2 border-b border-border">
                <span className="text-muted-foreground">Due date</span>
                <Badge variant="outline" className="text-xs">
                  {formatDayTime(assignment.dueDate)}
                </Badge>
              </div>
            )}
            <div className="flex items-center justify-between py-2 border-b border-border">
              <span className="text-muted-foreground">Languages</span>
              <div className="flex gap-1 flex-wrap justify-end">
                {(assignment.languages ?? []).map(({ language: { name: l } }) => (
                  <Badge key={l} variant="secondary" className="text-xs">{LANGUAGE_LABELS[l] ?? l}</Badge>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-border">
              <span className="text-muted-foreground">Public tests</span>
              <span className="font-medium">{assignment.problem?.testCases?.length ?? 0}</span>
            </div>
            {remainingAttempts !== null && (
              <div className="flex items-center justify-between py-2">
                <span className="text-muted-foreground">Remaining attempts</span>
                <span className="font-medium">{remainingAttempts}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default ProblemPanel;
