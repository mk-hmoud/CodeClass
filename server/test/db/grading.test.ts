import { describe, it, expect } from 'vitest';
import pool from '../../src/config/db';
import { calculateGrade } from '../../src/services/grading/Grader';
import { createSubmission } from '../../src/models/SubmissionModel';
import { createAssignment, one } from '../helpers/fixtures';

/**
 * Score = test results only: public 40% / private 60%, renormalised over the
 * groups a problem actually has. Runtime plays no part.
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
  it('gives a flawless submission full marks', async () => {
    const { result, row } = await grade({ points: 10 }, { passed: 3, total: 3, privatePassed: 1, privateTotal: 1 });
    expect(result.autoScore).toBe(10);
    expect(Number(row.auto_score)).toBe(10);
  });

  it('weights private tests 60% and public 40%', async () => {
    // public 2/2, private 0/1 -> 40%
    const { result } = await grade({ points: 10 }, { passed: 2, total: 3, privatePassed: 0, privateTotal: 1 });
    expect(result.autoScore).toBe(4);
  });

  it('does not cap an all-private problem (it used to stop at 66%)', async () => {
    const { result } = await grade(
      { points: 10, tests: [{ isPublic: false }, { isPublic: false }] },
      { passed: 2, total: 2, privatePassed: 2, privateTotal: 2 }
    );
    expect(result.autoScore).toBe(10);
  });

  it('ignores runtime: a slow full pass still gets full marks', async () => {
    const fx = await createAssignment({ points: 10 });
    const sid = await createSubmission({
      studentId: fx.student.roleId, assignmentId: fx.assignmentId, problemId: fx.problemId, language: 'python', code: 'x',
    });
    const r = await calculateGrade(
      sid, [], { passedTests: 3, totalTests: 3, privatePassedTests: 1, privateTotalTests: 1, averageRuntime: 99999 }, fx.assignmentId
    );
    expect(r.autoScore).toBe(10);
  });

  it('scores no test results as zero, not NaN', async () => {
    const { result } = await grade({ points: 10 }, { passed: 0, total: 0, privatePassed: 0, privateTotal: 0 });
    expect(result.autoScore).toBe(0);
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
    expect(r.autoScore).toBe(10);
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
