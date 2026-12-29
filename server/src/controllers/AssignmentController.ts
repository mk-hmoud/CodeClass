import { Request } from 'express';
import logger from '../config/logger';
import { assertInLabs } from '../middleware/LabAccess';
import { assertOwner } from '../middleware/OwnershipMiddleware';
import {
  canStudentAccessAssignment,
  createAssignment,
  deleteAssignment,
  getAssignmentById,
  getAssignmentForStudent,
  getAssignmentPreview,
  getAssignmentReleaseInfo,
  getRemainingAttempts,
  getStudentAssignmentProgress,
  getUpcomingDeadlines,
  ownsAssignmentParts,
  releaseGrades,
  updateAssignment,
} from '../models/AssignmentModel';
import { getLabLimit } from '../models/LabAccessModel';
import { getSubmissionsByAssignment } from '../models/SubmissionModel';
import { assignmentChanges, newAssignment } from '../schemas/assignment';
import { toStudentVerdict } from '../services/grading/studentVerdict';
import { badRequest, conflict, isDuplicate, notFound } from '../utils/errors';
import { isGradeVisible } from '../utils/gradeVisibility';
import { handler } from '../utils/handler';
import { bodyOf, parseId } from '../utils/input';

const MAX_DEADLINE_HOURS = 24 * 366;

const assignmentIdFrom = (req: Request): number => parseId(req.params.assignmentId, 'assignment');

/** The id of an assignment this student may open. */
const openAssignmentIdFrom = async (req: Request): Promise<number> => {
  const assignmentId = assignmentIdFrom(req);
  if (!(await canStudentAccessAssignment(assignmentId, req.user!.role_id))) throw notFound('Assignment not found');
  return assignmentId;
};

export const createAssignmentController = handler('Failed to create assignment', async (req, res) => {
  const assignment = bodyOf(req, newAssignment);
  if (!(await ownsAssignmentParts(req.user!.role_id, assignment))) {
    throw notFound('Classroom, group, problem or library not found');
  }

  const result = await createAssignment(assignment).catch((error) => {
    // For example the same language listed twice for one problem.
    throw isDuplicate(error)
      ? conflict('This assignment contains a duplicate entry. Please check for a repeated problem or language and try again.')
      : error;
  });
  logger.info({ fn: 'createAssignment', assignmentId: result.assignmentId }, `Assignment created with ID: ${result.assignmentId}`);
  res.status(201).json({ success: true, data: result });
});

export const getAssignmentByIdController = handler('Failed to fetch assignment', async (req, res) => {
  const user = req.user!;
  const assignmentId = assignmentIdFrom(req);
  if (user.role === 'student') {
    const assignment = await getAssignmentForStudent(assignmentId, user.role_id);
    await assertInLabs(req, assignmentId);
    res.json({ success: true, data: { assignment, submissions: null } });
    return;
  }
  await assertOwner(req, 'assignment', assignmentId);
  const assignment = await getAssignmentById(assignmentId);
  const submissions = user.role === 'instructor' ? await getSubmissionsByAssignment(assignmentId) : null;
  res.json({ success: true, data: { assignment, submissions } });
});

/**
 * "Preview as student": the exact student-facing projection of an assignment
 * (public tests only, instructor fields stripped), for the instructor who owns
 * it rather than for an enrolled student.
 */
export const getAssignmentPreviewController = handler('Failed to fetch assignment preview', async (req, res) => {
  res.json({ success: true, data: { assignment: await getAssignmentPreview(assignmentIdFrom(req)) } });
});

export const updateAssignmentController = handler('Failed to save the assignment', async (req, res) => {
  const assignmentId = assignmentIdFrom(req);
  await updateAssignment(assignmentId, bodyOf(req, assignmentChanges));
  logger.info({ fn: 'updateAssignment', assignmentId }, `Assignment ${assignmentId} changed`);
  res.json({ success: true, message: 'Assignment saved' });
});

/** Whether labs-only assignments already refuse students elsewhere, for the teacher's form. */
export const getLabLimitController = handler('Failed to load the lab settings', async (_req, res) => {
  res.json({ success: true, data: { enforced: (await getLabLimit()).enforced } });
});

export const deleteAssignmentController = handler('Failed to delete assignment', async (req, res) => {
  const assignmentId = assignmentIdFrom(req);
  await deleteAssignment(assignmentId);
  logger.info({ fn: 'deleteAssignment', assignmentId }, `Deleted assignment ID: ${assignmentId}`);
  res.json({ success: true, message: 'Assignment deleted successfully' });
});

export const getRemainingAttemptsController = handler('Could not fetch remaining attempts', async (req, res) => {
  // ?problemId narrows the count to one problem of the assignment.
  const problemId = req.query.problemId ? parseId(req.query.problemId, 'problem') : undefined;
  const remainingAttempts = await getRemainingAttempts(await openAssignmentIdFrom(req), req.user!.role_id, problemId);
  res.json({ success: true, data: { remainingAttempts } });
});

export const getMySubmissionController = handler('Could not fetch submission', async (req, res) => {
  const assignmentId = assignmentIdFrom(req);
  // Scoped to one problem of a multi-problem assignment when asked, so the
  // editor loads the submission for the problem being opened -- not whichever
  // problem the student last submitted.
  const problemId = req.query.problem ? parseId(req.query.problem, 'problem') : undefined;

  const [submission] = await getSubmissionsByAssignment(assignmentId, req.user!.role_id, problemId);
  if (!submission) {
    res.json({ success: true, data: null });
    return;
  }
  const releaseInfo = await getAssignmentReleaseInfo(assignmentId);
  const gradesReleased = releaseInfo ? isGradeVisible(releaseInfo) : true;
  res.json({
    success: true,
    data: {
      ...submission,
      verdict: toStudentVerdict(submission.verdict),
      gradesReleased,
      autoScore: gradesReleased ? submission.autoScore : null,
      manualScore: gradesReleased ? submission.manualScore : null,
      finalScore: gradesReleased ? submission.finalScore : null,
      feedback: gradesReleased ? submission.feedback : undefined,
    },
  });
});

/**
 * Per-problem progress for the signed-in student across one assignment, for the
 * multi-problem overview tracker and the in-editor problem rail. Scores are
 * release-gated per row with isGradeVisible, exactly like getMySubmission.
 */
export const getMyProgressController = handler('Could not fetch progress', async (req, res) => {
  const assignmentId = await openAssignmentIdFrom(req);
  const [rows, releaseInfo] = await Promise.all([
    getStudentAssignmentProgress(assignmentId, req.user!.role_id),
    getAssignmentReleaseInfo(assignmentId),
  ]);
  const gradesReleased = releaseInfo ? isGradeVisible(releaseInfo) : true;

  const progress = rows.map((r) => {
    // The displayed score follows the same rule as the editor status line:
    // a fully graded submission shows its final score, a system-graded one its
    // auto score, and anything else has no score yet. Then release-gate it.
    const score =
      r.gradingStatus === 'graded' ? r.finalScore
      : r.gradingStatus === 'system graded' ? r.autoScore
      : null;
    return {
      problemId: r.problemId,
      submitted: r.submitted,
      passedTests: r.passedTests,
      totalTests: r.totalTests,
      gradingStatus: r.gradingStatus,
      score: gradesReleased ? score : null,
      gradesReleased,
      remainingAttempts: r.maxSubmissions === null ? null : Math.max(0, r.maxSubmissions - r.attemptsUsed),
    };
  });
  res.json({ success: true, data: progress });
});

export const releaseGradesController = handler('Failed to release grades', async (req, res) => {
  const assignmentId = assignmentIdFrom(req);
  const result = await releaseGrades(assignmentId);
  if (!result) throw badRequest('Grade release is only applicable for assignments set to manual release');
  logger.info({ fn: 'releaseGrades', assignmentId }, `Grades released for assignment ${assignmentId}`);
  res.json({ success: true, data: result });
});

export const getUpcomingDeadlinesController = handler('Failed to fetch upcoming deadlines', async (req, res) => {
  const hours = Math.min(Number.parseInt(String(req.query.hours), 10) || 24, MAX_DEADLINE_HOURS);
  res.json({ success: true, data: await getUpcomingDeadlines(req.user!.role_id, hours) });
});
