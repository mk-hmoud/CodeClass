import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/apiError";
import {
  ArrowLeft, Sparkles, Plus, Trash2, Loader2, Check, RefreshCw,
  Terminal, FileCode2, Wand2, ChevronRight, Upload, Copy, Download, FileJson,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  generateProblemSet, generateProblemDraft, createProblem, NewProblem, GeneratedProblemDraft,
} from "@/services/ProblemService";
import { getClassrooms } from "@/services/ClassroomService";
import { Classroom } from "@/types/Classroom";
import { parseProblemImport, IMPORT_TEMPLATE, IMPORT_LLM_PROMPT } from "@/lib/problemImport";
import MarkdownEditor from "@/components/MarkdownEditor";
import SystemsAuthoring, { SystemsAuthoringHandle, SystemsDraft } from "./SystemsAuthoring";

type Kind = "standard" | "systems";
type StdTest = { input: string; expectedOutput: string; isPublic: boolean };

interface EditableDraft {
  id: string;
  title: string;
  description: string;
  testCases: StdTest[];       // standard
  systems?: SystemsDraft;     // systems seed (edits live in the pane)
  /** Bumped on regenerate so the systems pane remounts and re-seeds. */
  rev: number;
}

let uidSeq = 0;
const uid = () => `d${++uidSeq}`;

const toEditable = (d: GeneratedProblemDraft, kind: Kind): EditableDraft => ({
  id: uid(),
  title: d.title,
  description: d.description,
  testCases:
    kind === "standard"
      ? (d.testCases ?? []).map((t) => ({
          input: t.input ?? "",
          expectedOutput: t.expectedOutput ?? "",
          isPublic: t.isPublic === true,
        }))
      : [],
  systems: kind === "systems" ? (d.systems as SystemsDraft | undefined) : undefined,
  rev: 0,
});

/** Wraps SystemsAuthoring so each drafted systems problem keeps its own editor
 *  state, seeded once on mount. Remount (via key) to re-seed after regenerate. */
const SystemsDraftPane = forwardRef<SystemsAuthoringHandle, { seed?: SystemsDraft }>(
  ({ seed }, ref) => {
    const inner = useRef<SystemsAuthoringHandle | null>(null);
    useEffect(() => {
      if (seed) inner.current?.applyDraft(seed);
      // Seed once on mount; later edits are the instructor's.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useImperativeHandle(ref, () => ({
      getPayload: () => inner.current?.getPayload() ?? null,
      applyDraft: (d) => inner.current?.applyDraft(d),
    }));
    return <SystemsAuthoring ref={inner} />;
  }
);
SystemsDraftPane.displayName = "SystemsDraftPane";

const ProblemSetCreation: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [phase, setPhase] = useState<"form" | "review" | "done">("form");
  const [mode, setMode] = useState<"ai" | "import">(
    searchParams.get("mode") === "import" ? "import" : "ai"
  );
  /** Where the current drafts came from — hides AI-only actions (Regenerate). */
  const [source, setSource] = useState<"ai" | "import">("ai");

  // ── Generate form ──────────────────────────────────────────────────────────
  const [brief, setBrief] = useState("");
  const [count, setCount] = useState(5);
  const [kind, setKind] = useState<Kind>("standard");
  const [outputType, setOutputType] = useState<"text" | "sql">("text");
  const [generating, setGenerating] = useState(false);

  // ── Import ───────────────────────────────────────────────────────────────
  const [importText, setImportText] = useState("");
  const [showFormat, setShowFormat] = useState(false);

  // ── Review ───────────────────────────────────────────────────────────────
  const [drafts, setDrafts] = useState<EditableDraft[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [regenId, setRegenId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const systemsRefs = useRef<Map<string, SystemsAuthoringHandle | null>>(new Map());

  // ── Done ───────────────────────────────────────────────────────────────────
  const [created, setCreated] = useState<{ problemId: number; title: string }[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [targetClassroom, setTargetClassroom] = useState<string>("");

  const selected = drafts.find((d) => d.id === selectedId) ?? null;

  const patch = (id: string, next: Partial<EditableDraft>) =>
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...next } : d)));

  const handleGenerate = async () => {
    if (!brief.trim()) { toast.error("Describe the set you want first."); return; }
    setGenerating(true);
    try {
      const result = await generateProblemSet({
        brief,
        count,
        kind,
        outputType: kind === "standard" ? outputType : undefined,
      });
      if (result.length === 0) { toast.error("The AI didn't return a usable set. Try again."); return; }
      const editable = result.map((d) => toEditable(d, kind));
      setCreated([]);
      setDrafts(editable);
      setSelectedId(editable[0].id);
      setSource("ai");
      setPhase("review");
      toast.success(`Drafted ${editable.length} problem${editable.length === 1 ? "" : "s"} — review and edit before saving.`);
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to draft the set."));
    } finally {
      setGenerating(false);
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      setImportText(await file.text());
      toast.success(`Loaded ${file.name} — press "Load problems" to review.`);
    } catch {
      toast.error("Couldn't read that file.");
    }
  };

  const handleImport = () => {
    const result = parseProblemImport(importText);
    if ("error" in result) { toast.error(result.error); return; }
    const editable = result.problems.map((d) => toEditable(d, result.kind));
    setKind(result.kind);
    setOutputType(result.outputType);
    setCreated([]);
    setDrafts(editable);
    setSelectedId(editable[0].id);
    setSource("import");
    setPhase("review");
    toast.success(`Loaded ${editable.length} problem${editable.length === 1 ? "" : "s"} — review and edit before saving.`);
  };

  const copy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(`${label} copied`),
      () => toast.error("Couldn't copy")
    );
  };

  const downloadTemplate = () => {
    const blob = new Blob([IMPORT_TEMPLATE], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "codeclass-problems-template.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const regenerate = async (id: string) => {
    const d = drafts.find((x) => x.id === id);
    if (!d) return;
    setRegenId(id);
    try {
      const fresh = await generateProblemDraft({
        brief: `${brief}\n\nThis specific exercise — "${d.title}": ${d.description.slice(0, 200)}`,
        kind,
        outputType: kind === "standard" ? outputType : undefined,
        includeTestCases: true,
      });
      patch(id, {
        title: fresh.title,
        description: fresh.description,
        testCases:
          kind === "standard"
            ? (fresh.testCases ?? []).map((t) => ({
                input: t.input ?? "",
                expectedOutput: t.expectedOutput ?? "",
                isPublic: t.isPublic === true,
              }))
            : d.testCases,
        systems: kind === "systems" ? (fresh.systems as SystemsDraft | undefined) : undefined,
        rev: d.rev + 1,
      });
      toast.success("Regenerated — review it again.");
    } catch (err) {
      toast.error(apiErrorMessage(err, "Couldn't regenerate that one."));
    } finally {
      setRegenId(null);
    }
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => {
      const next = prev.filter((d) => d.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? null);
      return next;
    });
    systemsRefs.current.delete(id);
  };

  // standard test-case editing
  const addTest = (id: string) => {
    const d = drafts.find((x) => x.id === id);
    if (!d) return;
    patch(id, { testCases: [...d.testCases, { input: "", expectedOutput: "", isPublic: false }] });
  };
  const updateTest = (id: string, idx: number, next: Partial<StdTest>) => {
    const d = drafts.find((x) => x.id === id);
    if (!d) return;
    patch(id, { testCases: d.testCases.map((t, i) => (i === idx ? { ...t, ...next } : t)) });
  };
  const removeTest = (id: string, idx: number) => {
    const d = drafts.find((x) => x.id === id);
    if (!d) return;
    patch(id, { testCases: d.testCases.filter((_, i) => i !== idx) });
  };

  const handleSaveAll = async () => {
    if (drafts.length === 0) return;
    // Validate up front (abort before creating anything partial).
    for (const d of drafts) {
      if (!d.title.trim() || !d.description.trim()) {
        toast.error(`Every problem needs a title and description ("${d.title || "untitled"}").`);
        return;
      }
    }
    const payloads: NewProblem[] = [];
    for (const d of drafts) {
      let payload: NewProblem;
      if (kind === "systems") {
        const sys = systemsRefs.current.get(d.id)?.getPayload();
        if (!sys) {
          // getPayload already toasts the specific reason.
          toast.error(`Fix the systems config for "${d.title}" before saving.`);
          return;
        }
        payload = { title: d.title.trim(), description: d.description.trim(), ...sys };
      } else {
        payload = {
          title: d.title.trim(),
          description: d.description.trim(),
          // "sql" only changes how this page and the AI word things. SQL results
          // are stored and compared as text.
          outputType: "text",
          runtime: "standard",
          testCases: d.testCases,
        };
      }
      payloads.push(payload);
    }

    setSaving(true);
    // Each saved problem leaves the list, so trying again after a failure only
    // saves the ones that are missing instead of making copies.
    const all = [...created];
    try {
      for (const [i, payload] of payloads.entries()) {
        const problem = await createProblem(payload);
        all.push({ problemId: problem.problemId, title: payload.title });
        setCreated([...all]);
        removeDraft(drafts[i].id);
      }
      setPhase("done");
      getClassrooms().then((cs) => setClassrooms(cs.filter((c) => c.status !== "archived"))).catch(() => toast.error("Failed to load your classrooms"));
      toast.success(`Saved ${all.length} problem${all.length === 1 ? "" : "s"} to your library.`);
    } catch (err) {
      const reason = apiErrorMessage(err, "Something went wrong.");
      toast.error(all.length > 0
        ? `${reason} ${all.length} problem${all.length === 1 ? " is" : "s are"} already saved; the rest are still here, so you can save again.`
        : `Failed to save the set. ${reason}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAssignment = () => {
    if (!targetClassroom) { toast.error("Pick a classroom first."); return; }
    navigate(`/instructor/classrooms/${targetClassroom}/assignments/create`, {
      state: { preselectedProblemIds: created.map((c) => c.problemId) },
    });
  };

  // ── Render ───────────────────────────────────────────────────────────────
  const header = (
    <div className="border-b border-border bg-gradient-to-br from-background via-background to-muted/30">
      <div className="max-w-6xl mx-auto px-6 py-6">
        <button
          onClick={() => navigate("/instructor/dashboard")}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-5"
        >
          <ArrowLeft size={15} /> Back to Dashboard
        </button>
        <div className="flex items-center gap-2">
          <Wand2 size={20} className="text-primary" />
          <h1 className="text-2xl font-bold">Draft a problem set</h1>
        </div>
        <p className="text-muted-foreground text-sm mt-1">
          Describe a theme once; the AI drafts a ladder of small problems. Review and edit each, then save them all.
        </p>
      </div>
    </div>
  );

  if (phase === "form") {
    return (
      <div className="flex-1 flex flex-col">
        {header}
        <div className="max-w-2xl mx-auto w-full px-6 py-8 space-y-5">
          {/* Mode toggle: generate with AI, or import a file the instructor
              authored themselves (by hand or with their own LLM). */}
          <div className="inline-flex rounded-lg border border-border p-0.5 bg-muted/40">
            <button
              type="button"
              onClick={() => setMode("ai")}
              className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors",
                mode === "ai" ? "bg-background shadow-sm font-medium" : "text-muted-foreground hover:text-foreground")}
            >
              <Sparkles size={14} /> Generate with AI
            </button>
            <button
              type="button"
              onClick={() => setMode("import")}
              className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm transition-colors",
                mode === "import" ? "bg-background shadow-sm font-medium" : "text-muted-foreground hover:text-foreground")}
            >
              <Upload size={14} /> Import JSON
            </button>
          </div>

          {mode === "import" ? (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-sm">Paste JSON, or upload a file</Label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-primary cursor-pointer hover:underline">
                    <Upload size={13} /> Upload .json
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportFile(f); e.target.value = ""; }}
                    />
                  </label>
                </div>
                <Textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  className="mt-1.5 min-h-[220px] font-mono text-xs"
                  placeholder='{ "problems": [ { "title": "...", "description": "...", "testCases": [...] } ] }'
                />
              </div>

              <div className="rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => setShowFormat((s) => !s)}
                  className="w-full flex items-center justify-between px-4 py-2.5 text-sm"
                >
                  <span className="flex items-center gap-2"><FileJson size={14} /> Format &amp; example</span>
                  <ChevronRight size={15} className={cn("transition-transform", showFormat && "rotate-90")} />
                </button>
                {showFormat && (
                  <div className="border-t border-border p-4 space-y-3">
                    <p className="text-xs text-muted-foreground">
                      A file is an array of problems (or <code>{"{ \"problems\": [...] }"}</code>). All problems must be the
                      same kind. Standard uses <code>testCases</code> (stdin → expected stdout); systems uses a
                      <code> systems</code> object. The shape matches what the AI drafter produces.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => copy(IMPORT_TEMPLATE, "Example")}>
                        <Copy size={13} /> Copy example
                      </Button>
                      <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => copy(IMPORT_LLM_PROMPT, "LLM prompt")}>
                        <Copy size={13} /> Copy LLM prompt
                      </Button>
                      <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={downloadTemplate}>
                        <Download size={13} /> Download template
                      </Button>
                    </div>
                    <pre className="bg-muted/50 border border-border rounded-md p-3 text-[11px] font-mono overflow-x-auto max-h-56">
                      {IMPORT_TEMPLATE}
                    </pre>
                  </div>
                )}
              </div>

              <Button onClick={handleImport} disabled={!importText.trim()} className="gap-2 w-full">
                <Upload size={16} /> Load problems
              </Button>
            </div>
          ) : (
          <>
          <div>
            <Label htmlFor="set-brief" className="text-sm">What should the set be about?</Label>
            <Textarea
              id="set-brief"
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              disabled={generating}
              className="mt-1.5 min-h-[140px]"
              placeholder="e.g. A pointers ladder in C: start with dereferencing, then pointer arithmetic, swap via pointers, dynamic arrays, and finish with a double-pointer linked-list insert."
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label className="text-sm">How many</Label>
              <Select value={String(count)} onValueChange={(v) => setCount(Number(v))}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <SelectItem key={n} value={String(n)}>{n} problems</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-sm">Kind</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as Kind)}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="standard">Standard</SelectItem>
                  <SelectItem value="systems">Systems (C)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {kind === "standard" && (
              <div>
                <Label className="text-sm">Output</Label>
                <Select value={outputType} onValueChange={(v) => setOutputType(v as "text" | "sql")}>
                  <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="text">Text (stdout)</SelectItem>
                    <SelectItem value="sql">SQL</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <Button onClick={handleGenerate} disabled={generating || !brief.trim()} className="gap-2 w-full">
            {generating ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
            {generating ? `Drafting ${count} problems…` : "Generate set"}
          </Button>
          {generating && (
            <p className="text-xs text-muted-foreground text-center">
              Planning the ladder, then writing each problem — this can take a moment.
            </p>
          )}
          </>
          )}
        </div>
      </div>
    );
  }

  if (phase === "done") {
    return (
      <div className="flex-1 flex flex-col">
        {header}
        <div className="max-w-2xl mx-auto w-full px-6 py-8 space-y-6">
          <div className="flex items-center gap-2 text-success">
            <Check size={18} />
            <p className="font-semibold">{created.length} problem{created.length === 1 ? "" : "s"} saved to your library.</p>
          </div>
          <ul className="border border-border rounded-lg divide-y divide-border">
            {created.map((c, i) => (
              <li key={c.problemId} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-6 h-6 rounded-md bg-primary/15 text-primary flex items-center justify-center text-xs font-semibold">{i + 1}</span>
                <span className="truncate">{c.title}</span>
              </li>
            ))}
          </ul>

          <div className="border border-border rounded-lg p-4 space-y-3">
            <p className="text-sm font-medium">Create an assignment with these</p>
            <div className="flex items-center gap-2">
              <Select value={targetClassroom} onValueChange={setTargetClassroom}>
                <SelectTrigger className="flex-1"><SelectValue placeholder="Choose a classroom…" /></SelectTrigger>
                <SelectContent>
                  {classrooms.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button onClick={handleCreateAssignment} disabled={!targetClassroom} className="gap-1.5">
                Continue <ChevronRight size={15} />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Opens assignment creation with all {created.length} problems pre-loaded — set points, languages and schedule there.
            </p>
          </div>

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate("/instructor/dashboard")}>Done</Button>
            <Button
              variant="ghost"
              onClick={() => { setCreated([]); setDrafts([]); setBrief(""); setPhase("form"); }}
            >
              Draft another set
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // phase === "review"
  return (
    <div className="flex-1 flex flex-col">
      {header}
      <div className="max-w-6xl mx-auto w-full px-6 py-6">
        <div className="flex items-center justify-between mb-4">
          <div className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{drafts.length}</span> problem{drafts.length === 1 ? "" : "s"} drafted ·{" "}
            <Badge variant="outline" className="text-[11px] gap-1">
              {kind === "systems" ? <><Terminal size={10} />systems</> : <><FileCode2 size={10} />standard</>}
            </Badge>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setPhase("form")} disabled={saving}>Back</Button>
            <Button onClick={handleSaveAll} disabled={saving || drafts.length === 0} className="gap-2">
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              Save all {drafts.length}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[16rem_1fr] gap-5">
          {/* Master list */}
          <aside className="border border-border rounded-xl overflow-hidden h-fit">
            <ul className="divide-y divide-border">
              {drafts.map((d, i) => (
                <li key={d.id}>
                  <button
                    onClick={() => setSelectedId(d.id)}
                    className={cn(
                      "w-full flex items-start gap-2.5 px-3 py-2.5 text-left transition-colors",
                      d.id === selectedId ? "bg-primary/10" : "hover:bg-muted"
                    )}
                  >
                    <span className="text-[11px] font-semibold text-muted-foreground mt-0.5">{i + 1}.</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium truncate">{d.title || "Untitled"}</span>
                      {kind === "standard" && (
                        <span className="block text-[11px] text-muted-foreground mt-0.5">{d.testCases.length} tests</span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          {/* Detail editor */}
          <div className="border border-border rounded-xl p-5">
            {!selected ? (
              <p className="text-sm text-muted-foreground">No problems left — go back and generate again.</p>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-muted-foreground">Editing problem {drafts.findIndex((d) => d.id === selected.id) + 1}</h2>
                  <div className="flex items-center gap-1.5">
                    {source === "ai" && (
                      <Button
                        variant="outline" size="sm" className="gap-1.5"
                        onClick={() => regenerate(selected.id)}
                        disabled={regenId === selected.id}
                      >
                        {regenId === selected.id ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                        Regenerate
                      </Button>
                    )}
                    <Button
                      variant="ghost" size="sm"
                      className="gap-1.5 text-muted-foreground hover:text-destructive"
                      onClick={() => removeDraft(selected.id)}
                    >
                      <Trash2 size={13} /> Remove
                    </Button>
                  </div>
                </div>

                <div>
                  <Label className="text-sm">Title</Label>
                  <Input
                    value={selected.title}
                    onChange={(e) => patch(selected.id, { title: e.target.value })}
                    className="mt-1.5"
                  />
                </div>
                <div>
                  <Label className="text-sm">Description</Label>
                  <div className="mt-1.5">
                    <MarkdownEditor
                      value={selected.description}
                      onChange={(v) => patch(selected.id, { description: v })}
                      minHeight={180}
                    />
                  </div>
                </div>

                {kind === "standard" ? (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <Label className="text-sm">Test cases</Label>
                      <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => addTest(selected.id)}>
                        <Plus size={14} /> Add test
                      </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground mb-2">
                      AI-written expected outputs can be wrong — check each before saving.
                    </p>
                    <div className="space-y-3">
                      {selected.testCases.map((t, idx) => (
                        <div key={idx} className="border border-border rounded-md p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium">Test #{idx + 1}</span>
                            <div className="flex items-center gap-3">
                              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                                <Checkbox checked={t.isPublic} onCheckedChange={(c) => updateTest(selected.id, idx, { isPublic: c === true })} /> Public
                              </label>
                              <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => removeTest(selected.id, idx)}>
                                <Trash2 size={13} className="text-destructive" />
                              </Button>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            <div>
                              <Label className="text-xs">{outputType === "sql" ? "Setup SQL" : "Input (stdin)"}</Label>
                              <Textarea value={t.input} onChange={(e) => updateTest(selected.id, idx, { input: e.target.value })} className="mt-1 font-mono text-xs min-h-[60px]" />
                            </div>
                            <div>
                              <Label className="text-xs">Expected output</Label>
                              <Textarea value={t.expectedOutput} onChange={(e) => updateTest(selected.id, idx, { expectedOutput: e.target.value })} className="mt-1 font-mono text-xs min-h-[60px]" />
                            </div>
                          </div>
                        </div>
                      ))}
                      {selected.testCases.length === 0 && (
                        <p className="text-xs text-muted-foreground italic">No test cases — add at least one before saving.</p>
                      )}
                    </div>
                  </div>
                ) : null}

                {/* Systems panes: all mounted (so Save all can read each), only the
                    selected one visible. Keyed by id+rev so regenerate re-seeds. */}
                {kind === "systems" &&
                  drafts.map((d) => (
                    <div key={d.id} className={cn(d.id === selected.id ? "" : "hidden")}>
                      <SystemsDraftPane
                        key={`${d.id}:${d.rev}`}
                        seed={d.systems}
                        ref={(el) => systemsRefs.current.set(d.id, el)}
                      />
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProblemSetCreation;
