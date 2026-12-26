import React from "react";
import { Check, Circle, CircleDot } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatScore } from "@/lib/scores";
import { AssignmentProblem, ProblemProgress } from "@/types/Assignment";

export type ProblemStatus = "done" | "attempted" | "not_started";

/** done = submitted and every test passed; attempted = submitted but not all
 *  passed (or still pending); otherwise not started. Image/manual problems have
 *  no pass count, so a submission alone counts as attempted. */
export const problemStatus = (p?: ProblemProgress): ProblemStatus => {
  if (!p || !p.submitted) return "not_started";
  if (p.totalTests != null && p.totalTests > 0 && p.passedTests === p.totalTests) return "done";
  return "attempted";
};

interface Props {
  problems: AssignmentProblem[];
  activeProblemId?: number;
  progressById: Map<number, ProblemProgress>;
  onSelect: (problemId: number) => void;
  /** Horizontal strip for compact/stacked layouts; vertical column otherwise. */
  horizontal?: boolean;
}

const StatusIcon: React.FC<{ status: ProblemStatus; size?: number }> = ({ status, size = 14 }) => {
  if (status === "done") return <Check size={size} className="text-success" />;
  if (status === "attempted") return <CircleDot size={size} className="text-warning" />;
  return <Circle size={size} className="text-muted-foreground/50" />;
};

const ProblemRail: React.FC<Props> = ({ problems, activeProblemId, progressById, onSelect, horizontal }) => {
  const doneCount = problems.filter((ap) => problemStatus(progressById.get(ap.problem.problemId)) === "done").length;

  if (horizontal) {
    return (
      <div className="shrink-0 border-b border-border bg-background">
        <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-2">
          <span className="shrink-0 text-[11px] font-medium text-muted-foreground mr-1">
            {doneCount}/{problems.length}
          </span>
          {problems.map((ap, i) => {
            const pid = ap.problem.problemId;
            const status = problemStatus(progressById.get(pid));
            const active = pid === activeProblemId;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => onSelect(pid)}
                title={ap.problem.title}
                aria-label={`Problem ${i + 1}: ${ap.problem.title}`}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs transition-colors",
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted"
                )}
              >
                <StatusIcon status={status} size={12} />
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <aside className="shrink-0 w-56 border-r border-border bg-background flex flex-col overflow-hidden">
      <div className="px-3 py-2.5 border-b border-border shrink-0">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Problems</p>
        <p className="text-[11px] text-muted-foreground mt-0.5">
          <span className="font-semibold text-foreground">{doneCount}</span> of {problems.length} solved
        </p>
      </div>
      <nav className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {problems.map((ap, i) => {
          const pid = ap.problem.problemId;
          const prog = progressById.get(pid);
          const status = problemStatus(prog);
          const active = pid === activeProblemId;
          return (
            <button
              key={pid}
              type="button"
              onClick={() => onSelect(pid)}
              aria-current={active ? "true" : undefined}
              className={cn(
                "w-full flex items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors",
                active ? "bg-primary/10 text-foreground" : "hover:bg-muted text-foreground/90"
              )}
            >
              <span className="mt-0.5 shrink-0"><StatusIcon status={status} /></span>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-muted-foreground">{i + 1}.</span>
                  <span className={cn("text-sm truncate", active && "font-medium")}>{ap.problem.title}</span>
                </span>
                <span className="block text-[11px] text-muted-foreground mt-0.5">
                  {prog?.score != null
                    ? `${formatScore(prog.score)} / ${ap.points} pts`
                    : status === "done"
                    ? "Solved"
                    : status === "attempted"
                    ? prog && prog.totalTests
                      ? `${prog.passedTests ?? 0}/${prog.totalTests} tests`
                      : "Attempted"
                    : `${ap.points} pts`}
                </span>
              </span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
};

export default ProblemRail;
