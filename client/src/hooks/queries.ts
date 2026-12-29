import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as admin from "@/services/AdminService";
import * as assignments from "@/services/AssignmentService";
import * as attendance from "@/services/AttendanceService";
import * as classrooms from "@/services/ClassroomService";
import { getCollections } from "@/services/CollectionService";
import { getGroups } from "@/services/GroupService";
import { getLanguages } from "@/services/LanguageService";
import { getLibraries } from "@/services/LibraryService";
import { getAiStatus, getProblems } from "@/services/ProblemService";
import { getMySession, getQuizzesByClassroom } from "@/services/QuizService";
import { getSchemaLibraries } from "@/services/SchemaLibraryService";
import { QUIZZES_ENABLED } from "@/lib/features";
import { QuizListItem } from "@/types/Quiz";

// Everything the pages load from the server, one hook each. A page shows what
// it had before at once and gets the current state in the background. After a
// change, call useReload() with the key of what changed; a key also covers the
// longer keys that start with it.
export const keys = {
  classrooms: ["classrooms"],
  classroom: (classroomId: number) => ["classrooms", classroomId],
  groups: (classroomId: number) => ["classrooms", classroomId, "groups"],
  labSessions: (classroomId: number) => ["classrooms", classroomId, "labSessions"],
  assignment: (assignmentId: number) => ["assignments", assignmentId],
  assignmentDetails: (assignmentId: number, preview = false) => ["assignments", assignmentId, preview ? "preview" : "details"],
  attempts: (assignmentId: number) => ["assignments", assignmentId, "attempts"],
  progress: (assignmentId: number) => ["assignments", assignmentId, "progress"],
  deadlines: ["deadlines"],
  problems: ["problems"],
  collections: ["collections"],
  libraries: ["libraries"],
  schemaLibraries: ["schemaLibraries"],
  languages: ["languages"],
  admin: ["admin"],
  maintenance: ["admin", "maintenance"],
  labAccess: ["admin", "labAccess"],
};

/** Loads again whatever is under these keys. Ends when what is on screen is current. */
export const useReload = () => {
  const client = useQueryClient();
  return async (...changed: (readonly unknown[])[]): Promise<void> => {
    await Promise.all(changed.map((queryKey) => client.invalidateQueries({ queryKey })));
  };
};

// ── Classes ──────────────────────────────────────────────────────────────────

export const useClassrooms = (options?: { enabled?: boolean; failed?: string }) =>
  useQuery({
    queryKey: keys.classrooms,
    queryFn: classrooms.getClassrooms,
    enabled: options?.enabled,
    meta: { failed: options?.failed },
  });

export const useClassroom = (classroomId: number) =>
  useQuery({ queryKey: keys.classroom(classroomId), queryFn: () => classrooms.getClassroomById(classroomId) });

export const useGroups = (classroomId: number, failed?: string) =>
  useQuery({ queryKey: keys.groups(classroomId), queryFn: () => getGroups(classroomId), meta: { failed } });

/** Without a group: the sessions of the whole class and of every group. */
export const useLabSessions = (classroomId: number, groupId?: number) =>
  useQuery({
    queryKey: [...keys.labSessions(classroomId), groupId ?? "all"],
    queryFn: () => attendance.listSessions(classroomId, groupId),
  });

/** The quizzes a student can take now, with how far they are in each. Quizzes
 *  are hidden (lib/features.ts), so a failure here says nothing. */
export const useOpenQuizzes = (classroomId: number) =>
  useQuery({
    queryKey: [...keys.classroom(classroomId), "openQuizzes"],
    enabled: QUIZZES_ENABLED,
    queryFn: async () => {
      const now = new Date();
      const open = (await getQuizzesByClassroom(classroomId) as QuizListItem[]).filter((q) =>
        q.isPublished && !(q.startDate && now < new Date(q.startDate)) && !(q.endDate && now > new Date(q.endDate)));
      return Promise.all(open.map(async (quiz) => ({
        quiz,
        status: await getMySession(quiz.quizId).then((s): string | null => s?.status ?? null, () => null),
      })));
    },
  }).data ?? [];

// ── Assignments ──────────────────────────────────────────────────────────────

/** `preview`: as a student sees it, for the instructor who owns it. `maxAge`: do
 *  not load it again if it was loaded less than this many milliseconds ago. */
export const useAssignment = (assignmentId: number, preview = false, maxAge = 0) =>
  useQuery({
    staleTime: maxAge,
    queryKey: keys.assignmentDetails(assignmentId, preview),
    queryFn: async () => preview
      ? { ...(await assignments.getAssignmentPreview(assignmentId)), submissions: null }
      : assignments.getAssignmentById(assignmentId),
  });

/** The signed-in student's progress per problem, by problem id. */
export const useMyProgress = (assignmentId: number, enabled: boolean) =>
  useQuery({
    queryKey: keys.progress(assignmentId),
    queryFn: () => assignments.getMyProgress(assignmentId),
    enabled,
  });

/** null means unlimited. Without a problem: as the server counts the whole assignment. */
export const useRemainingAttempts = (assignmentId: number, enabled: boolean, problemId?: number) =>
  useQuery({
    queryKey: [...keys.attempts(assignmentId), problemId ?? "whole"],
    queryFn: () => assignments.getRemainingAttempts(assignmentId, problemId),
    enabled,
  });

export const useUpcomingDeadlines = (hours: number) =>
  useQuery({ queryKey: [...keys.deadlines, hours], queryFn: () => assignments.getUpcomingDeadlines(hours) });

export const useAttendanceReport = (assignmentId: number, sessionId: number | null) =>
  useQuery({
    queryKey: [...keys.assignment(assignmentId), "attendance", sessionId],
    queryFn: () => attendance.getAttendanceReport(assignmentId, sessionId!),
    enabled: sessionId !== null,
  });

/** Undefined until it is known. */
export const useLabLimitOn = (enabled: boolean) =>
  useQuery({ queryKey: ["labLimitOn"], queryFn: assignments.isLabLimitOn, enabled }).data;

// ── The instructor's problems and libraries ──────────────────────────────────
// Lists that can also be edited in place are in hooks/ownLists.ts.

export const useProblems = (failed?: string) =>
  useQuery({ queryKey: keys.problems, queryFn: getProblems, meta: { failed } });

export const useCollections = () =>
  useQuery({ queryKey: keys.collections, queryFn: getCollections, meta: { failed: "Failed to load collections" } });

export const useLibraries = (failed?: string) =>
  useQuery({ queryKey: keys.libraries, queryFn: getLibraries, meta: { failed } });

export const useSchemaLibraries = (options?: { enabled?: boolean; failed?: string }) =>
  useQuery({
    queryKey: keys.schemaLibraries,
    queryFn: getSchemaLibraries,
    enabled: options?.enabled,
    meta: { failed: options?.failed },
  });

export const useLanguages = () =>
  useQuery({
    queryKey: keys.languages,
    queryFn: getLanguages,
    staleTime: 5 * 60 * 1000,
    meta: { failed: "Failed to load the programming languages. Reload the page to try again." },
  });

/** Whether the AI buttons show. */
export const useAiEnabled = (): boolean =>
  useQuery({ queryKey: ["aiEnabled"], queryFn: getAiStatus, staleTime: 5 * 60 * 1000 }).data ?? false;

// ── Admin ────────────────────────────────────────────────────────────────────

export const useAllUsers = () => useQuery({ queryKey: [...keys.admin, "users"], queryFn: admin.fetchAllUsers });
export const useAllClassrooms = () => useQuery({ queryKey: [...keys.admin, "classrooms"], queryFn: admin.fetchAllClassroomsAdmin });
export const usePlatformCounts = () => useQuery({ queryKey: [...keys.admin, "counts"], queryFn: admin.fetchPlatformAnalytics });
export const useLabAccess = () => useQuery({ queryKey: keys.labAccess, queryFn: admin.fetchLabAccess });
export const useMaintenance = () => useQuery({ queryKey: keys.maintenance, queryFn: admin.getMaintenanceStatus });
