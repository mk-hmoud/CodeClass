import { api } from './APIclient';

export interface GradeUpdatePayload {
  submissionId: number;
  manualScore: number;
  feedback?: string | null;
}

export interface GradeUpdateResponse {
  submissionId: number;
  finalScore: number;
  gradingStatus: string;
}

export const updateManualGrade = ({ submissionId, manualScore, feedback }: GradeUpdatePayload) =>
  api.post<GradeUpdateResponse>(`/submissions/${submissionId}/grade`, { manualScore, feedback });
