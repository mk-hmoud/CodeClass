import { api } from './APIclient';
import { QuizCreationData, QuizUpdateData } from '../types/Quiz';

// Quizzes are hidden (lib/features.ts); their answers are not typed yet.
/* eslint-disable @typescript-eslint/no-explicit-any */

// ── Instructor ────────────────────────────────────────────────────────────────

export const createQuiz = (quiz: QuizCreationData) => api.post<{ quizId: number }>('/quizzes', quiz);
export const getQuizzesByClassroom = (classroomId: number) => api.get<any[]>(`/quizzes/classroom/${classroomId}`);
export const getQuizById = (quizId: number) => api.get<any>(`/quizzes/${quizId}`);
export const updateQuiz = (quizId: number, quiz: QuizUpdateData) => api.put(`/quizzes/${quizId}`, quiz);
export const togglePublishQuiz = (quizId: number) => api.patch<{ isPublished: boolean }>(`/quizzes/${quizId}/publish`);
export const deleteQuiz = (quizId: number) => api.delete(`/quizzes/${quizId}`);
export const getQuizResults = (quizId: number) => api.get<any[]>(`/quizzes/${quizId}/results`);

// ── Student ───────────────────────────────────────────────────────────────────

export const getMySession = (quizId: number) => api.get<any | null>(`/quizzes/${quizId}/my-session`);
export const startSession = (quizId: number) => api.post<any>(`/quizzes/${quizId}/sessions`);
export const getSession = (sessionId: number) => api.get<any>(`/quizzes/sessions/${sessionId}`);
export const submitSession = (sessionId: number) => api.post(`/quizzes/sessions/${sessionId}/submit`);
export const getSessionResults = (sessionId: number) => api.get<any>(`/quizzes/sessions/${sessionId}/results`);

export const submitProblemCode = (sessionId: number, quizProblemId: number, code: string, languageId: number) =>
  api.post<{ submissionId: number; jobId: number }>(`/quizzes/sessions/${sessionId}/problems/${quizProblemId}/submit`, { code, languageId });
export const getQuizSubmitStatus = (submissionId: number) => api.get<any>(`/quizzes/submissions/${submissionId}/status`);
