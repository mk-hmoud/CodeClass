import { describe, it, expect } from 'vitest';
import { interpretSubmitVerdict, quizJobId, submitVerdictKey } from '../../src/services/grading/Finalizer';

describe('interpretSubmitVerdict', () => {
  it('splits public and private results into the metrics the editor shows', () => {
    const v = interpretSubmitVerdict(
      JSON.stringify({
        status: 'completed',
        testResults: [
          { testCaseId: 1, status: 'passed', isPublic: true, executionTime: 10 },
          { testCaseId: 2, status: 'failed', isPublic: true, executionTime: 20 },
          { testCaseId: 3, status: 'passed', isPublic: false, executionTime: 30 },
        ],
      })
    );
    expect(v.kind).toBe('completed');
    expect(v.passedTests).toBe(2);
    expect(v.totalTests).toBe(3);
    expect(v.verdict.metrics).toEqual({
      privatePassedTests: 1,
      privateTestsTotal: 1,
      passedTests: 2,
      totalTests: 3,
      averageRuntime: 20,
    });
  });

  it('accepts a bare array of results', () => {
    const v = interpretSubmitVerdict(JSON.stringify([{ testCaseId: 1, status: 'passed', isPublic: true }]));
    expect(v.kind).toBe('completed');
    expect(v.passedTests).toBe(1);
  });

  it('reads compile errors from the nested error object the runners produce', () => {
    const v = interpretSubmitVerdict(
      JSON.stringify({
        status: 'compile_error',
        error: { errorType: 'COMPILATION_FAILED', errorMessage: "main.c:3: expected ';'", fullError: 'full' },
      })
    );
    expect(v.kind).toBe('compile_error');
    expect(v.verdict.error).toEqual({
      errorType: 'COMPILATION_FAILED',
      errorMessage: "main.c:3: expected ';'",
      fullError: 'full',
    });
  });

  it('still reads the older top-level compile error shape', () => {
    const v = interpretSubmitVerdict(JSON.stringify({ status: 'compile_error', errorMessage: 'bad' }));
    expect(v.verdict.error?.errorMessage).toBe('bad');
  });

  it('passes judge system errors through', () => {
    const v = interpretSubmitVerdict(
      JSON.stringify({ status: 'system_error', error: { errorType: 'JUDGE_TIMEOUT', errorMessage: 'too slow' } })
    );
    expect(v.kind).toBe('system_error');
    expect(v.verdict.error?.errorType).toBe('JUDGE_TIMEOUT');
  });

  it('treats unreadable output as a system error instead of throwing', () => {
    const v = interpretSubmitVerdict('{not json');
    expect(v.kind).toBe('system_error');
  });
});

describe('job keys', () => {
  it('prefixes quiz jobs so they cannot collide with assignment submission ids', () => {
    expect(quizJobId(42)).toBe('quiz-42');
    expect(submitVerdictKey(quizJobId(42))).not.toBe(submitVerdictKey(42));
  });
});
