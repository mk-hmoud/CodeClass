import React, { useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Textarea } from "@/components/ui/textarea";
import {
  GripVertical, Plus, X, ChevronDown, Check, FileCode2, Terminal, Users,
} from "lucide-react";
import { useCollections, useLibraries, useProblems } from "@/hooks/queries";
import { Problem } from "@/types/Problem";
import { Library } from "@/types/Library";
import { Language } from "@/types/Language";
import AssignmentCodeEditor from "@/components/editors/AssignmentCodeEditor";
import { LANGUAGE_LABELS, languageDefaultCode } from "@/lib/assignmentUtils";

/** One problem in the assignment, with its per-problem points and (for standard
 *  problems) its own language selection + starter code. Systems problems carry
 *  their files on the problem itself, so they need no languages here. */
export interface ProblemSetItem {
  problem: Problem;
  points: number;
  languages: string[];                 // selected language names (standard only)
  codeByLanguage: Record<string, string>;
  libraryIds: number[];                // helper-code libraries for grading (standard only)
  // Per-(test case) overrides for the assignment's selected lab group. Keyed by
  // testCaseId; blank fields keep the problem's original value.
  overrides: Record<number, { input: string; expectedOutput: string }>;
}


interface Props {
  value: ProblemSetItem[];
  onChange: (items: ProblemSetItem[]) => void;
  languages: Language[] | undefined;
  /** True when the assignment targets a specific lab group; enables per-problem
   *  test-case overrides for that group. */
  hasGroup: boolean;
  /** What is wrong with the set as a whole. */
  error?: string | null;
  /** Given once the rows should say that they lack a language. */
  needsLanguage?: (item: ProblemSetItem) => boolean;
}

const isSystems = (p: Problem) => p.runtime === "systems";

const ProblemSetBuilder: React.FC<Props> = ({ value, onChange, languages, hasGroup, error, needsLanguage }) => {
  const bank = useProblems("Failed to load your problems. Reload the page before creating the assignment.").data ?? [];
  const libraries = useLibraries("Failed to load code libraries").data ?? [];
  const collections = useCollections().data ?? [];
  const [collectionFilter, setCollectionFilter] = useState<number | "all" | "uncat">("all");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const visibleBank = bank.filter((p) => {
    if (collectionFilter === "uncat") return (p.collectionIds?.length ?? 0) === 0;
    if (typeof collectionFilter === "number") return (p.collectionIds ?? []).includes(collectionFilter);
    return true;
  });

  const takenIds = new Set(value.map((it) => it.problem.problemId));
  const totalPoints = value.reduce((s, it) => s + (Number(it.points) || 0), 0);

  const patch = (problemId: number, next: Partial<ProblemSetItem>) =>
    onChange(value.map((it) => (it.problem.problemId === problemId ? { ...it, ...next } : it)));

  const remove = (problemId: number) =>
    onChange(value.filter((it) => it.problem.problemId !== problemId));

  const toggleExpand = (problemId: number) =>
    setExpanded((prev) => {
      const n = new Set(prev);
      if (n.has(problemId)) n.delete(problemId);
      else n.add(problemId);
      return n;
    });

  const confirmAdd = () => {
    const additions = bank
      .filter((p) => picked.has(p.problemId) && !takenIds.has(p.problemId))
      .map<ProblemSetItem>((p) => ({ problem: p, points: 100, languages: [], codeByLanguage: {}, libraryIds: [], overrides: {} }));
    onChange([...value, ...additions]);
    setPicked(new Set());
    setPickerOpen(false);
  };

  const toggleLang = (item: ProblemSetItem, lang: string) => {
    const has = item.languages.includes(lang);
    const languagesNext = has ? item.languages.filter((l) => l !== lang) : [...item.languages, lang];
    const codeNext = { ...item.codeByLanguage };
    if (has) delete codeNext[lang];
    else codeNext[lang] = languageDefaultCode[lang.toLowerCase()] || `// starter code for ${lang}`;
    patch(item.problem.problemId, { languages: languagesNext, codeByLanguage: codeNext });
  };

  return (
    <Card>
      <CardContent className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Problems</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              The exercises in this assignment. Each is attempted and graded on its own; drag to reorder.
            </p>
          </div>
          <div className="text-xs text-muted-foreground shrink-0">
            Total <span className="font-semibold text-foreground">{totalPoints}</span> pts ·{" "}
            <span className="font-semibold text-foreground">{value.length}</span>{" "}
            problem{value.length === 1 ? "" : "s"}
          </div>
        </div>

        {value.length === 0 ? (
          <div className="border border-dashed border-border rounded-lg p-6 text-center text-sm text-muted-foreground">
            No problems yet. Add at least one to base this assignment on.
          </div>
        ) : (
          <Reorder.Group axis="y" values={value} onReorder={onChange} className="space-y-2.5">
            {value.map((item, i) => (
              <ProblemRow
                key={item.problem.problemId}
                item={item}
                index={i}
                languages={languages}
                libraries={libraries}
                hasGroup={hasGroup}
                error={needsLanguage?.(item) ? "Pick at least one language." : null}
                expanded={expanded.has(item.problem.problemId)}
                onToggleExpand={() => toggleExpand(item.problem.problemId)}
                onPoints={(pts) => patch(item.problem.problemId, { points: pts })}
                onLibraries={(libraryIds) => patch(item.problem.problemId, { libraryIds })}
                onRemove={() => remove(item.problem.problemId)}
                onToggleLang={(lang) => toggleLang(item, lang)}
                onCode={(lang, code) =>
                  patch(item.problem.problemId, {
                    codeByLanguage: { ...item.codeByLanguage, [lang]: code },
                  })
                }
                onOverride={(tcId, field, val) => {
                  const cur = item.overrides[tcId] ?? { input: "", expectedOutput: "" };
                  patch(item.problem.problemId, {
                    overrides: { ...item.overrides, [tcId]: { ...cur, [field]: val } },
                  });
                }}
              />
            ))}
          </Reorder.Group>
        )}

        {error && <p data-form-error="" role="alert" className="text-sm font-medium text-destructive">{error}</p>}
        <Button type="button" variant="outline" className="w-full gap-2" onClick={() => setPickerOpen(true)}>
          <Plus size={15} /> Add problems
        </Button>
      </CardContent>

      {/* Searchable picker over the whole problem bank */}
      <Dialog open={pickerOpen} onOpenChange={(o) => { setPickerOpen(o); if (!o) setPicked(new Set()); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add problems</DialogTitle>
          </DialogHeader>
          {collections.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pb-1">
              <span className="text-xs text-muted-foreground mr-0.5">Collection:</span>
              {([["all", "All"], ...collections.map((c) => [c.collectionId, c.name] as const), ["uncat", "Uncategorized"]] as const).map(
                ([val, label]) => {
                  const active = collectionFilter === val;
                  return (
                    <button
                      key={String(val)}
                      type="button"
                      onClick={() => setCollectionFilter(val as number | "all" | "uncat")}
                      className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${active ? "bg-primary/10 border-primary text-primary" : "border-border text-muted-foreground hover:bg-muted"}`}
                    >
                      {label}
                    </button>
                  );
                }
              )}
            </div>
          )}
          <Command className="border border-border rounded-lg">
            <CommandInput placeholder="Search problems by title or tag…" />
            <CommandList className="max-h-[60vh]">
              <CommandEmpty>No problems found.</CommandEmpty>
              <CommandGroup>
                {visibleBank.map((p) => {
                  const already = takenIds.has(p.problemId);
                  const sel = picked.has(p.problemId);
                  return (
                    <CommandItem
                      key={p.problemId}
                      value={`${p.title} ${p.tags ?? ""} ${p.runtime ?? ""}`}
                      disabled={already}
                      onSelect={() => {
                        if (already) return;
                        setPicked((prev) => {
                          const n = new Set(prev);
                          if (n.has(p.problemId)) n.delete(p.problemId);
                          else n.add(p.problemId);
                          return n;
                        });
                      }}
                      className="gap-3 py-2.5 items-start"
                    >
                      <span className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${sel ? "bg-primary border-primary text-primary-foreground" : "border-border"}`}>
                        {sel && <Check size={12} />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="font-medium truncate">{p.title}</span>
                          {isSystems(p) && <Badge variant="outline" className="text-[10px] shrink-0">systems</Badge>}
                          {already && <span className="text-[10px] text-muted-foreground shrink-0">added</span>}
                        </span>
                        {p.description && (
                          <span className="block text-xs text-muted-foreground truncate mt-0.5">{p.description}</span>
                        )}
                      </span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => { setPickerOpen(false); setPicked(new Set()); }}>
              Cancel
            </Button>
            <Button type="button" onClick={confirmAdd} disabled={picked.size === 0}>
              Add {picked.size > 0 ? picked.size : ""} problem{picked.size === 1 ? "" : "s"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

interface RowProps {
  item: ProblemSetItem;
  index: number;
  languages: Language[] | undefined;
  libraries: Library[];
  hasGroup: boolean;
  error: string | null;
  expanded: boolean;
  onToggleExpand: () => void;
  onPoints: (pts: number) => void;
  onLibraries: (libraryIds: number[]) => void;
  onRemove: () => void;
  onToggleLang: (lang: string) => void;
  onCode: (lang: string, code: string) => void;
  onOverride: (testCaseId: number, field: "input" | "expectedOutput", value: string) => void;
}

const ProblemRow: React.FC<RowProps> = ({
  item, index, languages, libraries, hasGroup, error, expanded, onToggleExpand, onPoints, onLibraries, onRemove, onToggleLang, onCode, onOverride,
}) => {
  const controls = useDragControls();
  const systems = isSystems(item.problem);

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={controls}
      className="rounded-lg border border-border bg-card"
    >
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-4 py-3.5">
        <button
          type="button"
          onPointerDown={(e) => controls.start(e)}
          className="cursor-grab active:cursor-grabbing text-muted-foreground/70 hover:text-muted-foreground touch-none shrink-0"
          aria-label="Drag to reorder"
        >
          <GripVertical size={16} />
        </button>
        <span className="w-7 h-7 rounded-md bg-primary/15 text-primary flex items-center justify-center text-sm font-semibold shrink-0">
          {index + 1}
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate">{item.problem.title}</div>
          <div className="flex items-center gap-2 mt-1.5">
            <Badge variant="outline" className="text-[10px]">
              {systems ? <><Terminal size={10} className="mr-1" />systems</> : <><FileCode2 size={10} className="mr-1" />standard</>}
            </Badge>
            {!systems && item.languages.length > 0 && (
              <span className="text-[10px] text-muted-foreground truncate">
                {item.languages.map((l) => LANGUAGE_LABELS[l] ?? l).join(", ")}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-border/60">
          <Input
            type="number"
            min={1}
            value={item.points}
            onChange={(e) => onPoints(Number(e.target.value))}
            className="h-8 w-16 text-sm"
            aria-label={`Points for ${item.problem.title}`}
          />
          <span className="text-xs text-muted-foreground">pts</span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onToggleExpand} aria-expanded={expanded} aria-label={`Settings of ${item.problem.title}`}>
            <ChevronDown size={15} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
          </Button>
          <button
            type="button"
            onClick={onRemove}
            className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            aria-label={`Remove ${item.problem.title}`}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {error && (
        <p data-form-error="" role="alert" className="px-4 pb-3 text-sm font-medium text-destructive">
          {error}{" "}
          {!expanded && <button type="button" onClick={onToggleExpand} className="underline">Choose</button>}
        </p>
      )}
      <Collapsible open={expanded}>
        <CollapsibleContent>
          <div className="border-t border-border px-3 py-3 space-y-3">
            {systems ? (
              <p className="text-xs text-muted-foreground">
                This is a <span className="font-medium">systems</span> problem — its files, build command and
                tests are defined on the problem itself, so there's no starter code to set here.
              </p>
            ) : (
              <>
                <div>
                  <p className="text-xs font-medium mb-1.5">Languages students may use</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(languages ?? []).map((lang) => {
                      const active = item.languages.includes(lang.name);
                      return (
                        <button
                          key={lang.language_id}
                          type="button"
                          onClick={() => onToggleLang(lang.name)}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors ${active ? "bg-primary/10 border-primary text-primary" : "border-border hover:bg-muted"}`}
                        >
                          {active && <Check size={12} />}
                          {LANGUAGE_LABELS[lang.name] ?? lang.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {item.languages.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-xs font-medium">Starter code</p>
                    {item.languages.map((lang) => (
                      <AssignmentCodeEditor
                        key={lang}
                        language={lang}
                        value={item.codeByLanguage[lang] ?? ""}
                        onChange={(v) => onCode(lang, v ?? "")}
                      />
                    ))}
                  </div>
                )}
                <div>
                  <p className="text-xs font-medium mb-1.5">
                    Libraries
                    {item.libraryIds.length > 0 && (
                      <span className="ml-1.5 font-normal text-muted-foreground">
                        {item.libraryIds.length} selected
                      </span>
                    )}
                  </p>
                  {libraries.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground">
                      No libraries yet — create one from the instructor dashboard's
                      "Libraries" tab.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {libraries.map((lib) => {
                        const selected = item.libraryIds.includes(lib.libraryId);
                        return (
                          <button
                            key={lib.libraryId}
                            type="button"
                            onClick={() =>
                              onLibraries(
                                selected
                                  ? item.libraryIds.filter((id) => id !== lib.libraryId)
                                  : [...item.libraryIds, lib.libraryId]
                              )
                            }
                            className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                              selected
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border text-muted-foreground hover:bg-muted"
                            }`}
                          >
                            {lib.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Optional helper code available to this problem's submissions when
                    grading. Pick several — their code is concatenated in the order
                    you select them.
                  </p>
                </div>
              </>
            )}

            {hasGroup && (item.problem.testCases?.length ?? 0) > 0 && (
              <div className="pt-1">
                <div className="flex items-center gap-1.5 text-xs font-medium mb-1">
                  <Users size={12} /> Test-case overrides for the selected group
                </div>
                <p className="text-[11px] text-muted-foreground mb-2">Leave a field blank to keep the problem's original value.</p>
                <div className="space-y-2">
                  {item.problem.testCases!.map((tc) => (
                    <div key={tc.testCaseId} className="rounded-md border border-border p-2 grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-muted-foreground">Input (original: {tc.input || "(none)"})</label>
                        <Textarea
                          className="mt-1 min-h-[52px] text-xs"
                          aria-label={`Input instead of ${tc.input || "none"}`}
                          value={item.overrides[tc.testCaseId!]?.input ?? ""}
                          onChange={(e) => onOverride(tc.testCaseId!, "input", e.target.value)}
                          placeholder="Keep original"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-muted-foreground">Expected (original: {tc.expectedOutput ?? ""})</label>
                        <Textarea
                          className="mt-1 min-h-[52px] text-xs"
                          aria-label={`Expected output instead of ${tc.expectedOutput ?? "none"}`}
                          value={item.overrides[tc.testCaseId!]?.expectedOutput ?? ""}
                          onChange={(e) => onOverride(tc.testCaseId!, "expectedOutput", e.target.value)}
                          placeholder="Keep original"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </Reorder.Item>
  );
};

export default ProblemSetBuilder;
