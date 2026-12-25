import React, { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FileText, Tag, BookOpen, Check, Eye, Terminal, FileCode2, Zap } from "lucide-react";
import { Assignment, AssignmentProblem } from "../../../../types/Assignment";
import { Problem } from "../../../../types/Problem";
import Markdown from "@/components/Markdown";

interface ProblemTabProps {
  assignment: Assignment;
}

const splitList = (value?: string, delimiter = ";") =>
  value ? value.split(delimiter).map((s) => s.trim()).filter(Boolean) : [];

const Section = ({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) => (
  <div className="space-y-3">
    <div className="flex items-center gap-2">
      <Icon size={14} className="text-muted-foreground" />
      <h3 className="text-sm font-semibold">{title}</h3>
    </div>
    {children}
  </div>
);

/** The full detail for one problem — description, prerequisites, outcomes, tags
 *  and test cases. Shared by the single- and multi-problem layouts. */
const ProblemDetail: React.FC<{ problem: Problem; points?: number }> = ({ problem: p, points }) => {
  const tagList = splitList(p.tags, ",");
  const prereqList = splitList(p.prerequisites, ";");
  const outcomeList = splitList(p.learning_outcomes, ";");
  const systems = p.runtime === "systems";

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-bold">{p.title}</h2>
        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="outline" className="text-[11px] gap-1">
            {systems ? <><Terminal size={10} />systems</> : <><FileCode2 size={10} />standard</>}
          </Badge>
          {points != null && (
            <Badge variant="outline" className="text-[11px] gap-1 text-muted-foreground">
              <Zap size={10} />{points} pts
            </Badge>
          )}
        </div>
      </div>

      <Section icon={FileText} title="Description">
        <div className="bg-muted/30 border border-border rounded-lg p-4">
          <Markdown>{p.description}</Markdown>
        </div>
      </Section>

      {prereqList.length > 0 && (
        <Section icon={BookOpen} title="Prerequisites">
          <ul className="space-y-2">
            {prereqList.map((pr, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-foreground/80">
                <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 shrink-0" />
                {pr}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {outcomeList.length > 0 && (
        <Section icon={BookOpen} title="Learning Outcomes">
          <ul className="space-y-2">
            {outcomeList.map((lo, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-foreground/80">
                <div className="w-1.5 h-1.5 rounded-full bg-primary mt-2 shrink-0" />
                {lo}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {tagList.length > 0 && (
        <Section icon={Tag} title="Tags">
          <div className="flex flex-wrap gap-1.5">
            {tagList.map((tag, i) => (
              <Badge key={i} variant="outline" className="text-[11px] border-violet-500/30 text-violet-600 bg-violet-500/8">
                {tag}
              </Badge>
            ))}
          </div>
        </Section>
      )}

      {p.testCases && p.testCases.length > 0 && (
        <Section icon={Check} title="Test Cases">
          <div className="space-y-3">
            {p.testCases.map((testCase, index) => (
              <div key={testCase.testCaseId} className="border border-border rounded-lg overflow-hidden">
                <div className="flex justify-between items-center px-4 py-2.5 bg-muted/30 border-b border-border">
                  <span className="text-xs font-medium text-muted-foreground">Test Case #{index + 1}</span>
                  {testCase.isPublic && (
                    <Badge variant="outline" className="text-[11px] border-green-500/30 text-green-600 bg-green-500/8 gap-1">
                      <Eye size={10} />Public
                    </Badge>
                  )}
                </div>
                <div className="grid grid-cols-2 divide-x divide-border">
                  <div className="p-3">
                    <p className="text-xs text-muted-foreground mb-1.5">Input</p>
                    <pre className="text-xs font-mono text-foreground/80 whitespace-pre-wrap">
                      {(testCase.stdin ?? testCase.input) || <span className="italic text-muted-foreground">empty</span>}
                    </pre>
                  </div>
                  <div className="p-3">
                    <p className="text-xs text-muted-foreground mb-1.5">Expected Output</p>
                    <pre className="text-xs font-mono text-foreground/80 whitespace-pre-wrap">
                      {testCase.expectedOutput}
                    </pre>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
};

const ProblemTab: React.FC<ProblemTabProps> = ({ assignment }) => {
  // An assignment is an ordered set of problems; fall back to the single primary
  // problem for legacy/degenerate assignments that have no `problems` array.
  const problems: AssignmentProblem[] =
    assignment.problems && assignment.problems.length > 0
      ? assignment.problems
      : [{ problem: assignment.problem, points: assignment.points ?? 0, position: 0 }];
  const isMulti = problems.length > 1;
  const [selected, setSelected] = useState(0);
  const active = problems[Math.min(selected, problems.length - 1)];

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-border">
        <h2 className="font-semibold text-sm">
          {isMulti ? `Problems (${problems.length})` : "Problem Details"}
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {isMulti
            ? "Every problem in this assignment — select one to see its specification."
            : "Full problem specifications and requirements"}
        </p>
      </div>

      {isMulti && (
        <div className="flex items-center gap-1.5 overflow-x-auto px-5 py-3 border-b border-border bg-muted/20">
          {problems.map((ap, i) => {
            const isActive = i === selected;
            return (
              <button
                key={ap.problem.problemId}
                type="button"
                onClick={() => setSelected(i)}
                title={ap.problem.title}
                className={`shrink-0 flex items-center gap-2 px-3 py-1.5 rounded-md border text-xs transition-colors ${
                  isActive
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                <span className="font-semibold">{i + 1}.</span>
                <span className="max-w-[12rem] truncate">{ap.problem.title}</span>
                {ap.problem.runtime === "systems" && <Terminal size={11} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      <div className="p-5">
        <ProblemDetail problem={active.problem} points={active.points} />
      </div>
    </div>
  );
};

export default ProblemTab;
