import apiClient from './APIclient';
import { Assignment, AssignmentAnalyticsPayload, ProblemProgress } from '../types/Assignment';
import { FullSubmission } from '../types/Submission';

export const createAssignment = async (assignmentData: any): Promise<Assignment> => {
  try {
    const response = await apiClient.post("/assignments", assignmentData);
    return response.data.data as Assignment;
  } catch (error) {
    console.error("Error creating assignment:", error);
    throw error;
  }
};

export const getAssignmentById = async (
  assignmentId: number
): Promise<any> => {
  try {
    const response = await apiClient.get(`/assignments/${assignmentId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    return response.data.data;
  } catch (error) {
    console.error("Error fetching assignment:", error);
    return null;
  }
};

/** Instructor "preview as student": the student-facing projection of an
 *  assignment (public tests only), authorized by ownership. */
export const getAssignmentPreview = async (assignmentId: number): Promise<any> => {
  try {
    const response = await apiClient.get(`/assignments/${assignmentId}/preview`);
    return response.data.data; // { assignment }
  } catch (error) {
    console.error("Error fetching assignment preview:", error);
    return null;
  }
};

export const deleteAssignment = (assignmentId: number) => {
  return apiClient.delete(`/assignments/${assignmentId}`);
};

export const getAssignments = async (): Promise<Assignment[]> => {
  try {
    const token = localStorage.getItem('token');
    if (!token) {
      console.error("No token found, user is not authenticated.");
      throw new Error("Unauthorized: No token provided");
    }

    const response = await apiClient.get("/assignments/assignments", {
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.data.data;
  } catch (error) {
    console.error("Failed to fetch assignments:", error);
    return [];
  }
};

export const getUpcomingDeadlines = async (hours: number = 24): Promise<Assignment[]> => {
  try {
    const response = await apiClient.get(`/assignments/upcoming-deadlines?hours=${hours}`);
    
    return response.data.data;
  } catch (error) {
    console.error(`Failed to fetch upcoming deadlines within ${hours} hours:`, error);
    return [];
  }
};

export async function getRemainingAttempts(assignmentId: number, problemId?: number): Promise<number> {
  const { data } = await apiClient.get<{ data: { remainingAttempts: number } }>(
    `/assignments/${assignmentId}/remaining-attempts`,
    { params: problemId != null ? { problemId } : undefined }
  );
  return data.data.remainingAttempts;
}

export async function getMySubmission(
  assignmentId: number,
  problemId?: number
): Promise<FullSubmission | null> {
  try {
    const { data } = await apiClient.get<{ success: boolean; submission: FullSubmission | null }>(
      `/assignments/${assignmentId}/my-submission`,
      { params: problemId != null ? { problem: problemId } : undefined }
    );
    return data.submission;
  } catch (error) {
    console.error("Error fetching my submission:", error);
    return null;
  }
}

/** Per-problem progress for the current student across a (multi-problem)
 *  assignment. Returns [] on error so callers can render without the data. */
export async function getMyProgress(assignmentId: number): Promise<ProblemProgress[]> {
  try {
    const { data } = await apiClient.get<{ success: boolean; progress: ProblemProgress[] }>(
      `/assignments/${assignmentId}/my-progress`
    );
    return data.progress ?? [];
  } catch (error) {
    console.error("Error fetching my progress:", error);
    return [];
  }
}

export async function releaseGrades(assignmentId: number): Promise<{ grades_released_at: string }> {
  const { data } = await apiClient.post<{ success: boolean; data: { grades_released_at: string } }>(
    `/assignments/${assignmentId}/release-grades`
  );
  return data.data;
}

export const getAssignmentAnalytics = async (
  assignmentId: string | number
): Promise<AssignmentAnalyticsPayload> => {
  try {
    const response = await apiClient.get<{
      data: AssignmentAnalyticsPayload;
    }>(`/assignments/${assignmentId}/analytics`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    });
    return response.data.data;
  } catch (error) {
    console.error("Error fetching assignment analytics:", error);
    throw error;
  }
};