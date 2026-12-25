import { useCallback, useEffect, useState } from "react";
import { Problem } from "@/types/Problem";
import {
  getProblems,
  updateProblem,
  deleteProblem,
} from "@/services/ProblemService";
import { toast } from "sonner";
import { apiErrorMessage } from "@/lib/apiError";

export function useProblems() {
  const [problems, setProblems] = useState<Problem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getProblems();
      setProblems(data);
      setError(null);
    } catch (err) {
      setError("Failed to load problems");
      toast.error("Failed to load problems");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const update = async (editedProblem: Problem) => {
    try {
      // The saved copy, because new test cases only get their ids on the server.
      const saved = await updateProblem(editedProblem);
      setProblems((prev) =>
        prev.map((p) =>
          p.problemId === editedProblem.problemId ? { ...p, ...saved } : p
        )
      );
      toast.success(`Problem "${editedProblem.title}" updated successfully`);
    } catch (err) {
      toast.error(apiErrorMessage(err, "Could not update problem"));
      throw err;
    }
  };

  const remove = async (problemId: number) => {
    try {
      await deleteProblem(problemId);
      setProblems((prev) => prev.filter((p) => p.problemId !== problemId));
      toast.success("Problem deleted successfully");
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to delete problem"));
      throw err;
    }
  };

  return { problems, setProblems, loading, error, reload, update, remove };
}
