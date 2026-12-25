import logger from "../../config/logger";
import pool from "../../config/db";
import type { PoolClient } from "pg";


/** The pool, or a client in the middle of a transaction. */
type Queryable = Pick<PoolClient, "query">;

export const calculateGrade = async (
  submissionId: number,
  metrics: {
    passedTests: number;
    totalTests: number;
    privatePassedTests: number;
    privateTotalTests: number;
  },
  db: Queryable = pool
): Promise<{
  autoScore: number;
  passedTests: number;
  totalTests: number;
  gradingStatus: 'system graded' | 'graded' | 'pending';
}> => {
  const fn = 'calculateGrade';
  logger.debug({ fn, submissionId }, "Start grading submission");
  logger.debug({ fn, metrics }, "Grading inputs");

  try {
    // Score against THIS problem's share of the points, not the whole
    // assignment's total. Falls back to the total only for a legacy submission
    // with no problem_id.
    const { rows } = await db.query(
      `SELECT a.grading_method, COALESCE(ap.points, a.points, 100) AS max_points
         FROM submissions s
         JOIN assignments a ON a.assignment_id = s.assignment_id
         LEFT JOIN assignment_problems ap
           ON ap.assignment_id = s.assignment_id AND ap.problem_id = s.problem_id
        WHERE s.submission_id = $1`,
      [submissionId]
    );
    if (!rows[0]) throw new Error(`Submission ${submissionId} not found`);
    const gradingMethod: string = rows[0].grading_method;
    const maxPoints = Number(rows[0].max_points);

    // The score is test results only. Private tests carry privateTestWeight of
    // it when a problem has both kinds.
    const weights = {
      privateTestWeight: 0.6,
    };
    logger.debug({ fn, weights }, "Using grading weights");
    
    const privateTotal = metrics.privateTotalTests;
    const privatePassed = metrics.privatePassedTests;
    const publicTotal = metrics.totalTests - privateTotal;
    const publicPassed = metrics.passedTests - privatePassed;

    // Public tests are worth (1 - privateTestWeight) of the test component and
    // private tests the rest -- but only across the categories that actually
    // have tests. Normalising matters: the previous version dropped the public
    // share entirely when a problem had no public tests, so an all-private
    // problem capped a flawless submission well below full marks.
    // A problem with no private tests was already handled, by a separate
    // branch; this covers both and the empty case in one place.
    let publicWeight = publicTotal > 0 ? 1 - weights.privateTestWeight : 0;
    let privateWeight = privateTotal > 0 ? weights.privateTestWeight : 0;
    const weightSum = publicWeight + privateWeight;
    if (weightSum > 0) {
      publicWeight /= weightSum;
      privateWeight /= weightSum;
    }

    const publicTestScore = publicTotal > 0
      ? (publicPassed / publicTotal) * 100 * publicWeight
      : 0;
    const privateTestScore = privateTotal > 0
      ? (privatePassed / privateTotal) * 100 * privateWeight
      : 0;

    logger.debug(
      {
        fn,
        publicPassed, publicTotal, publicWeight, publicTestScore,
        privatePassed, privateTotal, privateWeight, privateTestScore,
      },
      "Test scores computed per visibility, weights normalised over present categories"
    );

    // A submission with no test results at all scores 0 on correctness rather
    // than NaN, which used to poison the whole percentage via 0/0.
    const weightedTestScore = metrics.totalTests > 0
      ? publicTestScore + privateTestScore
      : 0;
    logger.debug(
      { fn, publicTestScore, privateTestScore, weightedTestScore },
      "Weighted test score calculated"
    );

    let percentageScore = weightedTestScore;
    percentageScore = Math.max(0, Math.min(100, percentageScore));
    
    let finalScore = (percentageScore / 100) * maxPoints;
    finalScore = Math.round(finalScore * 100) / 100; 
    
    logger.debug(
      { fn, percentageScore, maxPoints, finalScore },
      "Final auto score calculated"
    );

    let gradingStatus: 'system graded' | 'graded' | 'pending' = 'pending';
    if (gradingMethod === 'Automatic'){ 
      gradingStatus = 'graded';
    } else if (gradingMethod === 'Hybrid') {
      gradingStatus = 'system graded';
    }

    logger.debug(
      { fn, submissionId, gradingStatus },
      "Grading status determined"
    );

    // Automatic grading is final; otherwise the instructor sets the final score.
    await db.query(
      `UPDATE submissions
          SET auto_score = $1, grading_status = $2,
              final_score = CASE WHEN $3 THEN $1 ELSE final_score END
        WHERE submission_id = $4`,
      [finalScore, gradingStatus, gradingMethod === 'Automatic', submissionId]
    );
    logger.debug(
      { fn, submissionId, finalScore, gradingStatus },
      "Submission score updated"
    );

    return {
      autoScore: finalScore,
      passedTests: metrics.passedTests,
      totalTests:  metrics.totalTests,
      gradingStatus
    };

  } catch (err) {
    logger.error({ fn, err, submissionId }, "Unhandled error in calculateGrade");
    throw err;
  }
};

/** The grade itself was refused (out of range, wrong grading method); the
 *  message is meant for the instructor. */
export class InvalidGradeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidGradeError";
  }
}

export interface ManualGradeResult {
  submissionId: number;
  finalScore: number;
  gradingStatus: 'graded';
  feedback: string | null;
}

interface UpdateManualGradeParams {
  submissionId: number;
  manualScore: number;
  feedback?: string | null;
}

export async function updateManualGrade({
  submissionId,
  manualScore,
  feedback,
}: UpdateManualGradeParams): Promise<ManualGradeResult> {
  const fn = "updateManualGrade";
  logger.debug(
    { fn, submissionId, manualScore, feedbackPreview: feedback?.substring(0, 50) },
    "Starting manual grade update"
  );

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const subRes = await client.query(`
      SELECT
        s.submission_id,
        s.assignment_id,
        s.auto_score,
        a.grading_method,
        a.points,
        ap.points AS problem_points
      FROM submissions s
      JOIN assignments a ON s.assignment_id = a.assignment_id
      LEFT JOIN assignment_problems ap
        ON ap.assignment_id = s.assignment_id AND ap.problem_id = s.problem_id
      WHERE s.submission_id = $1
      FOR UPDATE OF s
    `, [submissionId]);

    if (subRes.rowCount === 0) {
      throw new Error(`Submission ${submissionId} not found`);
    }

    const row = subRes.rows[0];
    const assignmentId = row.assignment_id;
    const grading_method = row.grading_method;
    // Bound the manual score by THIS problem's points (its share of the
    // assignment), falling back to the assignment total for legacy rows.
    const maxPoints = row.problem_points ?? row.points ?? 100;
    
    const auto_score = row.auto_score !== null ? parseFloat(row.auto_score) : null;
    
    logger.debug(
      { fn, submissionId, assignmentId, grading_method, maxPoints, auto_score, manualScore },
      "Loaded submission and assignment for manual grading"
    );

    if (manualScore < 0 || manualScore > maxPoints) {
      throw new InvalidGradeError(`Manual score must be between 0 and ${maxPoints}`);
    }

    if (!['Hybrid', 'Manual'].includes(grading_method)) {
      throw new InvalidGradeError(`Manual grading not allowed for ${grading_method} assignments`);
    }

    let finalScore: number;
    switch (grading_method) {
      case 'Hybrid':
        if (auto_score === null) {
          throw new InvalidGradeError("This submission has no system score yet, so it cannot be graded.");
        }
        
        logger.debug(
          { fn, submissionId, auto_score, manualScore },
          "Hybrid grading calculation"
        );
        finalScore = (auto_score + manualScore) / 2;
        finalScore = Number(finalScore.toFixed(2)); 
        logger.debug(
          { fn, submissionId, finalScore },
          "Hybrid final score computed"
        );
        break;
      
      case 'Manual':
        finalScore = Number(manualScore.toFixed(2));
        logger.debug(
          { fn, submissionId, finalScore },
          "Manual final score computed"
        );
        break;

      default:
        throw new Error(`Unhandled grading method: ${grading_method}`);
    }

    const updRes = await client.query(`
      UPDATE submissions
      SET manual_score = $1,
          final_score = $2,
          feedback = $3,
          grading_status = 'graded'
      WHERE submission_id = $4
      RETURNING feedback
    `, [manualScore, finalScore, feedback ?? null, submissionId]);

    await client.query('COMMIT');
    logger.debug(
      { fn, submissionId, finalScore },
      "Manual grade updated successfully"
    );


    return { submissionId, finalScore, gradingStatus: 'graded', feedback: updRes.rows[0].feedback };
  } catch (error) {
    await client.query('ROLLBACK');
    logger.error({ fn, submissionId, error }, "Error updating manual grade");
    throw error;
  } finally {
    client.release();
  }
}