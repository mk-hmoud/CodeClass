import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import EditorSpinner from "@/components/student/editor/EditorSpinner";
import SolveWorkspace from "@/components/student/editor/SolveWorkspace";
import ProblemRail from "@/components/student/ProblemRail";
import { useAssignment, useMyProgress } from "@/hooks/queries";
import { useIsCompactLayout } from "@/hooks/use-media-query";
import { apiErrorMessage } from "@/lib/apiError";
import { Assignment } from "@/types/Assignment";
import { usePageTitle } from "@/hooks/usePageTitle";

/** The assignment with the chosen problem as its `problem`, which is what the
 *  editor works on. Unchanged when there is no such problem. */
const withActiveProblem = (a: Assignment, problemId?: number): Assignment => {
  const match = a.problems?.find((ap) => ap.problem?.problemId === problemId);
  return match ? { ...a, problem: match.problem, languages: match.languages ?? a.languages } : a;
};

/** An assignment loaded this recently, by the page before, is used as it is. */
const JUST_LOADED_MS = 60_000;

/** Loads the assignment, shows its problems in the rail when there are several,
 *  and mounts the editor anew for each one. */
const CodeEditorPage = ({ preview = false }: { preview?: boolean } = {}) => {
  const navigate = useNavigate();
  const { classroomId, assignmentId } = useParams();
  const location = useLocation();
  const isCompact = useIsCompactLayout();
  // Without ?problem= this is the first problem.
  const activeProblemId = Number(new URLSearchParams(location.search).get("problem")) || undefined;

  const { data, error, dataUpdatedAt, isFetchedAfterMount } = useAssignment(Number(assignmentId), preview, JUST_LOADED_MS);
  // The editor takes its starter code once, so it opens on what the page before
  // it has just loaded, or else waits for the current state.
  const [justLoaded] = useState(() => Date.now() - dataUpdatedAt < JUST_LOADED_MS);
  const assignment = data?.assignment;
  usePageTitle(assignment?.title);
  const progress = useMyProgress(Number(assignmentId), !preview).data;

  // The editor fills the window; only its panels scroll.
  useEffect(() => {
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; document.documentElement.style.overflow = ""; };
  }, []);

  useEffect(() => {
    if (assignment || !error) return;
    toast.error(apiErrorMessage(error, "Failed to load assignment"));
    navigate(preview
      ? `/instructor/classrooms/${classroomId}/assignments/${assignmentId}/view`
      : `/student/classrooms/${classroomId}/view`);
  }, [assignment, error, navigate, preview, classroomId, assignmentId]);

  const problems = assignment?.problems ?? [];
  const isMulti = problems.length > 1;
  const resolvedProblemId = activeProblemId ?? problems[0]?.problem?.problemId;
  const progressById = useMemo(
    () => new Map(progress?.map((p) => [p.problemId, p])),
    [progress]
  );

  const selectProblem = (pid: number) => {
    if (pid === resolvedProblemId) return;
    const base = preview
      ? `/instructor/classrooms/${classroomId}/assignments/${assignmentId}/preview/solve`
      : `/student/classrooms/${classroomId}/assignments/${assignmentId}/solve`;
    navigate(`${base}?problem=${pid}`);
  };

  if (!assignment || !(justLoaded || isFetchedAfterMount)) {
    return <EditorSpinner className="h-screen" />;
  }

  return (
    <main className="h-screen flex flex-col overflow-hidden bg-background">
      {isMulti && isCompact && (
        <ProblemRail
          problems={problems}
          activeProblemId={resolvedProblemId}
          progressById={progressById}
          onSelect={selectProblem}
          horizontal
        />
      )}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {isMulti && !isCompact && (
          <ProblemRail
            problems={problems}
            activeProblemId={resolvedProblemId}
            progressById={progressById}
            onSelect={selectProblem}
          />
        )}
        <div className="flex-1 min-w-0">
          <SolveWorkspace
            key={resolvedProblemId ?? "primary"}
            preview={preview}
            assignment={withActiveProblem(assignment, resolvedProblemId)}
            onBack={() => navigate(preview
              ? `/instructor/classrooms/${classroomId}/assignments/${assignmentId}/preview`
              : `/student/classrooms/${classroomId}/assignments/${assignmentId}/view`)}
          />
        </div>
      </div>
    </main>
  );
};

export default CodeEditorPage;
