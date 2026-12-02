import { Problem } from "./Problem"
import { AssignmentLanguage } from "./Language";

/** One problem's membership in a multi-problem assignment. */
export interface AssignmentProblem {
  problem: Problem;
  points: number;
  position: number;
  languages?: AssignmentLanguage[];
}

export interface Assignment {
  assignmentId: number;
  classroomId: number;
  /** Primary problem (problems[0].problem). Kept for single-problem callers. */
  problem: Problem;
  /** Every problem in the assignment, ordered by position. */
  problems?: AssignmentProblem[];
  title: string;
  description: string;
  points?: number;
  grading_method: "Manual" | "Automatic" | "Hybrid";
  max_submissions?: number;
  assigned_at: Date;
  publishDate?: Date;
  dueDate?: Date;
  languages?: AssignmentLanguage[];
  submissions?: number;
  avgScore?: number;
  completed?: boolean;
  status?: "active" | "expired";
  submitted?: boolean;
  finalScore?: number;
  /** Total problems in the assignment (list views). */
  problemCount?: number;
  /** How many of them this student has submitted at least once (list views). */
  submittedProblemCount?: number;
  grade_release_mode?: "immediate" | "on_deadline" | "manual";
  grades_released_at?: Date;
}


/** One problem's progress for the signed-in student, from
 *  GET /assignments/:id/my-progress. Powers the multi-problem overview tracker
 *  and the in-editor problem rail. */
export interface ProblemProgress {
  problemId: number;
  submitted: boolean;
  passedTests: number | null;
  totalTests: number | null;
  gradingStatus: "pending" | "system graded" | "graded" | null;
  /** Release-gated: null until the grade is visible to the student. */
  score: number | null;
  gradesReleased: boolean;
  /** null = unlimited attempts. */
  remainingAttempts: number | null;
}

export interface AssignmentCreationData {
  classroomId: number;
  /** Primary problem; for multi-problem it must equal problems[0].problemId. */
  problemId: number;
  /** Full ordered problem set. Omit for a single-problem assignment. */
  problems?: Array<{
    problemId: number;
    points?: number;
    position?: number;
    languages?: Array<{ languageId: number; initial_code?: string }>;
    /** @deprecated single library — superseded by libraryIds. */
    libraryId?: number | null;
    /** Helper-code libraries linked to this problem, in link order. */
    libraryIds?: number[];
  }>;
  title?: string;
  description?: string;
  points?: number;
  grading_method: "Manual" | "Automatic" | "Hybrid";
  max_submissions?: number;
  publish_date?: Date | string;
  due_date?: Date | string;
  grade_release_mode?: "immediate" | "on_deadline" | "manual";
  libraryId?: number;
  groupId?: number;
  testCaseOverrides?: Array<{
    testCaseId: number;
    input?: string;
    expectedOutput?: string;
  }>;
  languages: Array<{
    languageId: number;
    initial_code?: string;
  }>;
}

export interface AssignmentAnalyticsPayload {
  totalSubmissions: number;
  distinctSubmitters: number;
  averageScore: number;
  medianScore: number;

  scoreDistribution: Array<{
    range: string;
    count: number;
    color: string;
  }>;

  attemptsPerStudent: {
    average: number;
    median: number;
    max: number;
    distribution: Array<{
      attempts: string;
      count: number;
    }>;
  };

  submissionTimeline: Array<{
    day: string;
    hour: string;
    value: number;
  }>;

  averageRuntime: number;

  runtimeDistribution: {
    min: number;
    q1: number;
    median: number;
    q3: number;
    max: number;
  };

  testPassRates: {
    public: number;
    private: number;
  };

  mostMissedTests: Array<{
    id: string;
    description: string;
    failRate: number;
  }>;

  commonErrorPatterns: Array<{
    type: string;
    count: number;
  }>;

  runtimeErrors: {
    count: number;
    percentage: number;
    types: Array<{
      type: string;
      count: number;
    }>;
  };

  slowestTestCases: Array<{
    id: string;
    description: string;
    avgRuntime: number;
  }>;

  submissionTrend: Array<{
    date: string;
    count: number;
  }>;

  assignmentTitle?: string;
  dueDate?: Date;
  points?: number;
}
