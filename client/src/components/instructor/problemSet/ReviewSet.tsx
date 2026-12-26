import { Dispatch, forwardRef, SetStateAction, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Check, FileCode2, Loader2, RefreshCw, Terminal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import MarkdownEditor from "@/components/MarkdownEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { editable, Kind, ProblemDraft, SetRequest } from "./drafts";
import DraftTests from "./DraftTests";
import { apiErrorMessage } from "@/lib/apiError";
import { cn } from "@/lib/utils";
import SystemsAuthoring, { SystemsAuthoringHandle, SystemsDraft } from "@/pages/instructor/SystemsAuthoring";
import { createProblem, generateProblemDraft, NewProblem } from "@/services/ProblemService";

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

export interface SavedProblem { problemId: number; title: string }

interface Props {
  drafts: ProblemDraft[];
  setDrafts: Dispatch<SetStateAction<ProblemDraft[]>>;
  kind: Kind;
  outputType: SetRequest["outputType"];
  /** What the AI was asked, to ask it again for one problem. Absent for a file. */
  request?: SetRequest;
  /** Saved before a failure, so no longer in the list. */
  savedCount: number;
  onSaved: (problem: SavedProblem) => void;
  onAllSaved: () => void;
  onBack: () => void;
}

/** The list of drafted problems next to the one being changed. */
const ReviewSet = ({ drafts, setDrafts, kind, outputType, request, savedCount, onSaved, onAllSaved, onBack }: Props) => {
  const [selectedId, setSelectedId] = useState<number>();
  const [regenId, setRegenId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const systemsRefs = useRef<Map<number, SystemsAuthoringHandle | null>>(new Map());
  const selected = drafts.find((d) => d.id === selectedId) ?? drafts[0];

  const patch = (id: number, next: Partial<ProblemDraft>) =>
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...next } : d)));

  const remove = (id: number) => {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
    systemsRefs.current.delete(id);
  };

  const regenerate = async (draft: ProblemDraft) => {
    if (!request) return;
    setRegenId(draft.id);
    try {
      const fresh = await generateProblemDraft({
        brief: `${request.brief}\n\nThis specific exercise — "${draft.title}": ${draft.description.slice(0, 200)}`,
        kind,
        outputType: kind === "standard" ? outputType : undefined,
        includeTestCases: true,
      });
      patch(draft.id, { ...editable(fresh, kind), rev: draft.rev + 1 });
      toast.success("Regenerated — review it again.");
    } catch (err) {
      toast.error(apiErrorMessage(err, "Couldn't regenerate that one."));
    } finally {
      setRegenId(null);
    }
  };

  /** What to save for a draft, or null after saying what is wrong with it. */
  const payloadOf = (d: ProblemDraft): NewProblem | null => {
    const title = d.title.trim();
    const description = d.description.trim();
    if (kind === "systems") {
      const systems = systemsRefs.current.get(d.id)?.getPayload();
      if (systems) return { title, description, ...systems };
      // getPayload already toasts the specific reason.
      toast.error(`Fix the systems config for "${d.title}" before saving.`);
      return null;
    }
    // "sql" only changes how this page and the AI word things. SQL results
    // are stored and compared as text.
    return { title, description, outputType: "text", runtime: "standard", testCases: d.testCases };
  };

  const handleSaveAll = async () => {
    // Everything is checked first, so that a mistake saves nothing.
    const incomplete = drafts.find((d) => !d.title.trim() || !d.description.trim());
    if (incomplete) {
      toast.error(`Every problem needs a title and description ("${incomplete.title || "untitled"}").`);
      return;
    }
    const payloads: { id: number; payload: NewProblem }[] = [];
    for (const d of drafts) {
      const payload = payloadOf(d);
      if (!payload) return;
      payloads.push({ id: d.id, payload });
    }

    setSaving(true);
    // Each saved problem leaves the list, so trying again after a failure only
    // saves the ones that are missing instead of making copies.
    let saved = savedCount;
    try {
      for (const { id, payload } of payloads) {
        const { problemId } = await createProblem(payload);
        saved += 1;
        onSaved({ problemId, title: payload.title });
        remove(id);
      }
      toast.success(`Saved ${saved} problem${saved === 1 ? "" : "s"} to your library.`);
      onAllSaved();
    } catch (err) {
      const reason = apiErrorMessage(err, "Something went wrong.");
      toast.error(saved > 0
        ? `${reason} ${saved} problem${saved === 1 ? " is" : "s are"} already saved; the rest are still here, so you can save again.`
        : `Failed to save the set. ${reason}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto w-full px-6 py-6">
      <div className="flex items-center justify-between mb-4">
        <div className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{drafts.length}</span> problem{drafts.length === 1 ? "" : "s"} drafted ·{" "}
          <Badge variant="outline" className="text-xs gap-1">
            {kind === "systems" ? <><Terminal size={10} />systems</> : <><FileCode2 size={10} />standard</>}
          </Badge>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onBack} disabled={saving}>Back</Button>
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
                    d.id === selected?.id ? "bg-primary/10" : "hover:bg-muted"
                  )}
                >
                  <span className="text-xs font-semibold text-muted-foreground mt-0.5">{i + 1}.</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium truncate">{d.title || "Untitled"}</span>
                    {kind === "standard" && (
                      <span className="block text-xs text-muted-foreground mt-0.5">{d.testCases.length} test{d.testCases.length === 1 ? "" : "s"}</span>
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
                  {request && (
                    <Button
                      variant="outline" size="sm" className="gap-1.5"
                      onClick={() => regenerate(selected)}
                      disabled={regenId === selected.id}
                    >
                      {regenId === selected.id ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                      Regenerate
                    </Button>
                  )}
                  <Button
                    variant="ghost" size="sm"
                    className="gap-1.5 text-muted-foreground hover:text-destructive"
                    onClick={() => remove(selected.id)}
                  >
                    <Trash2 size={13} /> Remove
                  </Button>
                </div>
              </div>

              <div>
                <Label htmlFor="draft-title" className="text-sm">Title</Label>
                <Input
                  id="draft-title"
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

              {kind === "standard" && (
                <DraftTests
                  tests={selected.testCases}
                  isSql={outputType === "sql"}
                  onChange={(testCases) => patch(selected.id, { testCases })}
                />
              )}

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
  );
};

export default ReviewSet;
