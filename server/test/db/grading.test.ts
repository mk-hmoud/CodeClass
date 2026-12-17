import { describe, it, expect } from 'vitest';
import pool from '../../src/config/db';
import { calculateGrade } from '../../src/services/grading/Grader';
import { createSubmission } from '../../src/models/SubmissionModel';
import { createAssignment, one } from '../helpers/fixtures';

/**
 * Score = 85% tests (public 40% / private 60%, renormalised over the groups a
 * problem actually has) + 15% performance. With no runtime history the
 * performance part is the default 70, i.e. 10.5 percentage points.
 */
const grade = async (
  opts: Parameters<typeof createAssignment>[0],
  m: { passed: number; total: number; privatePassed: number; privateTotal: number }
) => {
  const fx = await createAssignment(opts);
  const submissionId = await createSubmission({
    studentId: fx.student.roleId,
    assignmentId: fx.assignmentId,
    problemId: fx.problemId,
    language: 'python',
    code: 'x',
  });
  const result = await calculateGrade(
    submissionId,
    [],
    { passedTests: m.passed, totalTests: m.total, privatePassedTests: m.privatePassed, privateTotalTests: m.privateTotal, averageRuntime: 10 },
    fx.assignmentId
  );
  const row = await one(`SELECT auto_score, final_score, grading_status FROM submissions WHERE submission_id = $1`, [submissionId]);
  return { fx, result, row };
};

describe('calculateGrade', () => {
  it('gives a flawless submission 85 + 10.5 = 95.5% of the problem points', async () => {
    const { result, row } = await grade({ points: 10 }, { passed: 3, total: 3, privatePassed: 1, privateTotal: 1 });
    expect(result.autoScore).toBe(9.55);
    expect(Number(row.auto_score)).toBe(9.55);
  });

  it('weights private tests 60% and public 40%', async () => {
    // public 2/2, private 0/1 -> 40 * 0.85 + 10.5 = 44.5%
    const { result } = await grade({ points: 10 }, { passed: 2, total: 3, privatePassed: 0, privateTotal: 1 });
    expect(result.autoScore).toBe(4.45);
  });

  it('does not cap an all-private problem (it used to stop at 66%)', async () => {
    const { result } = await grade(
      { points: 10, tests: [{ isPublic: false }, { isPublic: false }] },
      { passed: 2, total: 2, privatePassed: 2, privateTotal: 2 }
    );
    expect(result.autoScore).toBe(9.55);
  });

  it('scores no test results as zero correctness, not NaN', async () => {
    const { result } = await grade({ points: 10 }, { passed: 0, total: 0, privatePassed: 0, privateTotal: 0 });
    expect(result.autoScore).toBe(1.05);
  });

  it("grades against the problem's points, not the assignment total", async () => {
    const fx = await createAssignment({ points: 10 });
    await pool.query(`UPDATE assignments SET points = 100 WHERE assignment_id = $1`, [fx.assignmentId]);
    const submissionId = await createSubmission({
      studentId: fx.student.roleId, assignmentId: fx.assignmentId, problemId: fx.problemId, language: 'python', code: 'x',
    });
    const r = await calculateGrade(
      submissionId, [], { passedTests: 3, totalTests: 3, privatePassedTests: 1, privateTotalTests: 1, averageRuntime: 10 }, fx.assignmentId
    );
    expect(r.autoScore).toBe(9.55);
  });

  it('sets the final score for Automatic grading', async () => {
    const { row } = await grade({ gradingMethod: 'Automatic' }, { passed: 3, total: 3, privatePassed: 1, privateTotal: 1 });
    expect(row.grading_status).toBe('graded');
    expect(Number(row.final_score)).toBe(Number(row.auto_score));
  });

  it('leaves the final score to the instructor for Hybrid grading', async () => {
    const { row } = await grade({ gradingMethod: 'Hybrid' }, { passed: 3, total: 3, privatePassed: 1, privateTotal: 1 });
    expect(row.grading_status).toBe('system graded');
    expect(row.final_score).toBeNull();
  });
});
