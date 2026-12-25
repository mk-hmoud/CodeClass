import apiClient from './APIclient';
import { AssignmentCreationData, ProblemProgress, RawAssignment, UpcomingDeadline } from '../types/Assignment';
import { FullSubmission } from '../types/Submission';

export const createAssignment = async (assignmentData: AssignmentCreationData): Promise<{ assignmentId: number }> => {
  try {
    const response = await apiClient.post("/assignments", assignmentData);
    return response.data.data;
  } catch (error) {
    console.error("Error creating assignment:", error);
    throw error;
  }
};

export const getAssignmentById = async (
  assignmentId: number
): Promise<{ assignment: RawAssignment; submissions: FullSubmission[] | null }> => {
  const response = await apiClient.get(`/assignments/${assignmentId}`);
  return response.data.data;
};

/** Instructor "preview as student": the student-facing projection of an
 *  assignment (public tests only), authorized by ownership. */
export const getAssignmentPreview = async (assignmentId: number): Promise<{ assignment: RawAssignment }> => {
  const response = await apiClient.get(`/assignments/${assignmentId}/preview`);
  return response.data.data; // { assignment }
};

export const deleteAssignment = (assignmentId: number) => {
  return apiClient.delete(`/assignments/${assignmentId}`);
};

export const getUpcomingDeadlines = async (hours: number = 24): Promise<UpcomingDeadline[]> => {
  const response = await apiClient.get(`/assignments/upcoming-deadlines?hours=${hours}`);
  return response.data.data;
};

/** null means unlimited. */
export async function getRemainingAttempts(assignmentId: number, problemId?: number): Promise<number | null> {
  const { data } = await apiClient.get<{ data: { remainingAttempts: number | null } }>(
    `/assignments/${assignmentId}/remaining-attempts`,
    { params: problemId != null ? { problemId } : undefined }
  );
  return data.data.remainingAttempts;
}

export async function getMySubmission(
  assignmentId: number,
  problemId?: number
): Promise<FullSubmission | null> {
  const { data } = await apiClient.get<{ success: boolean; submission: FullSubmission | null }>(
    `/assignments/${assignmentId}/my-submission`,
    { params: problemId != null ? { problem: problemId } : undefined }
  );
  return data.submission;
}

/** Per-problem progress for the current student across a (multi-problem)
 *  assignment. */
export async function getMyProgress(assignmentId: number): Promise<ProblemProgress[]> {
  const { data } = await apiClient.get<{ success: boolean; progress: ProblemProgress[] }>(
    `/assignments/${assignmentId}/my-progress`
  );
  return data.progress ?? [];
}

export async function releaseGrades(assignmentId: number): Promise<{ grades_released_at: string }> {
  const { data } = await apiClient.post<{ success: boolean; data: { grades_released_at: string } }>(
    `/assignments/${assignmentId}/release-grades`
  );
  return data.data;
}
