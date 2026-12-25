import { api } from './APIclient';
import { JudgeVerdict, TestCase } from '@/types/TestCase';

export interface CodeFile {
  path: string;
  content: string;
}

/** A queued job; its verdict comes from getRunStatus or getSubmitStatus. */
export interface JudgeJob {
  jobId: string;
}

export const runCode = (
  code: string,
  language: string,
  testCases: TestCase[],
  outputType?: 'text' | 'image',
  assignmentId?: number,
  problemId?: number
) => api.post<JudgeJob>('/judge/run', { code, language, testCases, outputType, assignmentId, problemId });

export const runSystems = (assignmentId: number, files: CodeFile[], problemId?: number) =>
  api.post<JudgeJob>('/judge/run', { runtime: 'systems', assignmentId, files, problemId });

export const submit = (assignmentId: number, code: string, language: string, files?: CodeFile[], problemId?: number) =>
  api.post<JudgeJob>('/judge/submit', { assignmentId, code, language, files, problemId });

/** Instructor preview: grades against all tests and records nothing. */
export const previewGrade = (assignmentId: number, code: string, language: string, files?: CodeFile[], problemId?: number) =>
  api.post<JudgeJob>('/judge/preview-grade', { assignmentId, code, language, files, problemId });

export const getRunStatus = (jobId: string) => api.get<JudgeVerdict>(`/judge/status/run/${jobId}`);
export const getSubmitStatus = (jobId: string) => api.get<JudgeVerdict>(`/judge/status/submit/${jobId}`);
