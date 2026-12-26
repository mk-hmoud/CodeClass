import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SavedProblem } from "./ReviewSet";
import { useClassrooms } from "@/hooks/queries";

/** After saving: the way on to an assignment with these problems. */
const SavedSet = ({ problems, onStartOver }: { problems: SavedProblem[]; onStartOver: () => void }) => {
  const navigate = useNavigate();
  const classrooms = (useClassrooms({ failed: "Failed to load your classrooms" }).data ?? [])
    .filter((c) => c.status !== "archived");
  const [targetClassroom, setTargetClassroom] = useState<string>("");

  const handleCreateAssignment = () =>
    navigate(`/instructor/classrooms/${targetClassroom}/assignments/create`, {
      state: { preselectedProblemIds: problems.map((p) => p.problemId) },
    });

  return (
    <div className="max-w-2xl mx-auto w-full px-6 py-8 space-y-6">
      <div className="flex items-center gap-2 text-success">
        <Check size={18} />
        <p className="font-semibold">{problems.length} problem{problems.length === 1 ? "" : "s"} saved to your library.</p>
      </div>
      <ul className="border border-border rounded-lg divide-y divide-border">
        {problems.map((c, i) => (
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
            <SelectTrigger aria-label="Class" className="flex-1"><SelectValue placeholder="Choose a classroom…" /></SelectTrigger>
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
          Opens assignment creation with all {problems.length} problems pre-loaded — set points, languages and schedule there.
        </p>
      </div>

      <div className="flex gap-2">
        <Button variant="outline" onClick={() => navigate("/instructor/dashboard")}>Done</Button>
        <Button
          variant="ghost"
          onClick={onStartOver}
        >
          Draft another set
        </Button>
      </div>
    </div>
  );
};

export default SavedSet;
