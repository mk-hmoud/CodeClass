import { api } from './APIclient';
import { Assignment, AssignmentCreationData, ProblemProgress, UpcomingDeadline } from '../types/Assignment';
import { FullSubmission } from '../types/Submission';

export const createAssignment = (assignment: AssignmentCreationData) => api.post<{ assignmentId: number }>('/assignments', assignment);

/** `submissions` is for the instructor who owns the assignment. */
export const getAssignmentById = (assignmentId: number) =>
  api.get<{ assignment: Assignment; submissions: FullSubmission[] | null }>(`/assignments/${assignmentId}`);

/** Instructor "preview as student": the assignment as a student sees it (public
 *  tests only), for the instructor who owns it. */
export const getAssignmentPreview = (assignmentId: number) => api.get<{ assignment: Assignment }>(`/assignments/${assignmentId}/preview`);

export const deleteAssignment = (assignmentId: number) => api.delete(`/assignments/${assignmentId}`);

export const getUpcomingDeadlines = (hours: number) => api.get<UpcomingDeadline[]>('/assignments/upcoming-deadlines', { hours });

/** null means unlimited. */
export const getRemainingAttempts = async (assignmentId: number, problemId?: number): Promise<number | null> =>
  (await api.get<{ remainingAttempts: number | null }>(`/assignments/${assignmentId}/remaining-attempts`, { problemId })).remainingAttempts;

export const getMySubmission = (assignmentId: number, problemId?: number) =>
  api.get<FullSubmission | null>(`/assignments/${assignmentId}/my-submission`, { problem: problemId });

/** The signed-in student's progress on each problem of an assignment. */
export const getMyProgress = (assignmentId: number) => api.get<ProblemProgress[]>(`/assignments/${assignmentId}/my-progress`);

export const releaseGrades = (assignmentId: number) => api.post<{ grades_released_at: string }>(`/assignments/${assignmentId}/release-grades`);
