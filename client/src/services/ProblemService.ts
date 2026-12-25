import { api } from './APIclient';
import { Problem } from '../types/Problem';

export type NewProblem = Pick<Problem, 'title' | 'description'> & Partial<Omit<Problem, 'problemId'>>;

export const getProblems = () => api.get<Problem[]>('/problems');
export const createProblem = (problem: NewProblem) => api.post<{ problemId: number }>('/problems', problem);
export const updateProblem = (problem: Problem) => api.put<Problem>(`/problems/${problem.problemId}`, problem);
export const deleteProblem = (problemId: number) => api.delete(`/problems/${problemId}`);

// ── AI drafting: the caller reviews everything before it is saved. ───────────

export interface SuggestedTestCase {
  input: string;
  expectedOutput: string;
  isPublic: boolean;
  rationale?: string;
}

export interface SystemsFileDraft {
  path: string;
  content: string;
  role: 'template' | 'readonly' | 'hidden';
}

export interface SystemsTestDraft {
  stdin: string;
  env: string;
  expectedOutput: string;
  isPublic: boolean;
  compare: 'exact' | 'unordered';
  rationale?: string;
}

export interface GeneratedProblemDraft {
  title: string;
  description: string;
  testCases?: SuggestedTestCase[];
  systems?: {
    buildCommand: string;
    entrypoint: string;
    files: SystemsFileDraft[];
    testCases: SystemsTestDraft[];
  };
}

/** Whether the server has an AI provider, which decides if the AI buttons show. */
export const getAiStatus = async (): Promise<boolean> => {
  try {
    return (await api.get<{ enabled: boolean }>('/problems/ai/status')).enabled;
  } catch {
    return false;
  }
};

export const suggestTestCases = (params: {
  title: string;
  description: string;
  outputType?: string;
  count?: number;
  existingInputs?: string[];
}) => api.post<SuggestedTestCase[]>('/problems/ai/suggest-test-cases', params);

/** One problem from a plain-language brief: title and description, plus test
 *  cases (standard) or the build command, files and tests (systems). */
export const generateProblemDraft = (params: {
  brief: string;
  outputType?: string;
  kind?: 'standard' | 'systems';
  includeTestCases?: boolean;
  testCaseCount?: number;
}) => api.post<GeneratedProblemDraft>('/problems/ai/generate-problem', params);

/** A set of small problems, each a little harder, from one brief. */
export const generateProblemSet = async (params: {
  brief: string;
  count?: number;
  kind?: 'standard' | 'systems';
  outputType?: string;
}): Promise<GeneratedProblemDraft[]> =>
  (await api.post<{ problems: GeneratedProblemDraft[] }>('/problems/ai/generate-problem-set', params)).problems;
