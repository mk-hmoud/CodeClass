import React from "react";
import { Problem } from "../../../../types/Problem";
import ProblemCard from "./ProblemCard";

interface ProblemListProps {
  problems: Problem[];
  onView: (problem: Problem) => void;
  onEdit: (problem: Problem, e: React.MouseEvent) => void;
  onDelete: (problem: Problem, e: React.MouseEvent) => void;
  selectable?: boolean;
  selectedIds?: Set<number>;
  onToggleSelect?: (id: number) => void;
  collectionsById?: Map<number, string>;
}

const ProblemList: React.FC<ProblemListProps> = ({
  problems,
  onView,
  onEdit,
  onDelete,
  selectable = false,
  selectedIds,
  onToggleSelect,
  collectionsById,
}) => {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {problems.map((problem) => (
        <ProblemCard
          key={problem.problemId}
          problem={problem}
          onView={onView}
          onEdit={onEdit}
          onDelete={onDelete}
          selectable={selectable}
          selected={selectedIds?.has(problem.problemId) ?? false}
          onToggleSelect={onToggleSelect}
          collectionsById={collectionsById}
        />
      ))}
    </div>
  );
};

export default ProblemList;
