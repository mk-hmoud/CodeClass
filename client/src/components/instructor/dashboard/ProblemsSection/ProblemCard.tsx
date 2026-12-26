import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Edit, Trash, Terminal, FolderOpen } from "lucide-react";
import { Problem } from "@/types/Problem";
import { cn } from "@/lib/utils";

interface ProblemCardProps {
  problem: Problem;
  onView: (problem: Problem) => void;
  onEdit: (problem: Problem, e: React.MouseEvent) => void;
  onDelete: (problem: Problem, e: React.MouseEvent) => void;
  /** Selection mode (for bulk collection assignment). */
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: number) => void;
  /** id → collection name, for showing membership badges. */
  collectionsById?: Map<number, string>;
}

const ProblemCard: React.FC<ProblemCardProps> = ({
  problem,
  onView,
  onEdit,
  onDelete,
  selectable = false,
  selected = false,
  onToggleSelect,
  collectionsById,
}) => {
  const memberNames = (problem.collectionIds ?? [])
    .map((id) => collectionsById?.get(id))
    .filter((n): n is string => !!n);

  const handleClick = () => {
    if (selectable) onToggleSelect?.(problem.problemId);
    else onView(problem);
  };

  return (
    <Card
      className={cn(
        "relative bg-card border-border hover:border-primary/40 hover:bg-muted/40 transition-colors flex flex-col h-full",
        selectable && selected && "border-primary ring-1 ring-primary/40 bg-primary/5"
      )}
    >
      <CardContent className="p-4 flex flex-col gap-2 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 flex-1 min-w-0">
            {selectable && (
              <Checkbox
                checked={selected}
                onCheckedChange={() => onToggleSelect?.(problem.problemId)}
                className="mt-0.5 shrink-0"
                aria-label={`Select ${problem.title}`}
              />
            )}
            <h3 className="text-sm font-semibold leading-snug flex-1 min-w-0">
              {/* The button covers the whole card. */}
              <button type="button" onClick={handleClick} className="text-left line-clamp-2 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring">
                {problem.title}
              </button>
            </h3>
          </div>
          {!selectable && (
            <div className="relative z-10 flex gap-1 shrink-0">
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`Edit ${problem.title}`}
                onClick={(e) => onEdit(problem, e)}
              >
                <Edit size={14} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive"
                aria-label={`Delete ${problem.title}`}
                onClick={(e) => onDelete(problem, e)}
              >
                <Trash size={14} />
              </Button>
            </div>
          )}
        </div>

        {(problem.runtime === "systems" || memberNames.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {problem.runtime === "systems" && (
              <Badge variant="outline" className="text-[10px] gap-1"><Terminal size={10} />systems</Badge>
            )}
            {memberNames.slice(0, 2).map((name) => (
              <Badge key={name} variant="outline" className="text-[10px] gap-1 border-primary/30 text-primary bg-primary/5">
                <FolderOpen size={10} />{name}
              </Badge>
            ))}
            {memberNames.length > 2 && (
              <span className="text-[10px] text-muted-foreground">+{memberNames.length - 2}</span>
            )}
          </div>
        )}

        <p className="text-xs text-muted-foreground line-clamp-2 mt-auto">{problem.description}</p>
      </CardContent>
    </Card>
  );
};

export default ProblemCard;
