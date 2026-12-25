import logger from '../config/logger';
import { Request, Response } from 'express';
import { createAssignment, getAssignments, getAssignmentById, deleteAssignment, getRemainingAttempts, getAssignmentForStudent, getAssignmentPreviewForInstructor, getUpcomingDeadlines, getAssignmentReleaseInfo, getAssignmentOwnerInstructorId, ownsAssignmentParts, releaseGrades, getStudentAssignmentProgress, ASSIGNMENT_NOT_ACCESSIBLE } from '../models/AssignmentModel';
import { getInstructorByUserId } from '../models/InstructorModel';
import { getSubmissionsByAssignment } from '../models/SubmissionModel';
import { isGradeVisible } from '../utils/gradeVisibility';
import { toStudentVerdict } from '../services/grading/studentVerdict';


export const createAssignmentController = async (req: Request, res: Response): Promise<void> => {
  const functionName = 'createAssignmentController';
  try {
    logger.info({ fn: functionName }, 'Received request to create assignment.');

    if (req.user?.role !== "instructor") {
      logger.warn(
        { fn: functionName, userId: req.user?.id, role: req.user?.role },
        `User ${req.user?.id} is not an instructor`
      );
      res.status(403).json({ success: false, message: 'Forbidden: instructor role required' });
      return;
    }

    const assignmentData = req.body;
    if (!(await ownsAssignmentParts(req.user.role_id, assignmentData))) {
      res.status(404).json({ success: false, message: 'Classroom, group, problem or library not found' });
      return;
    }
    const result = await createAssignment(assignmentData);
    logger.info({ fn: functionName, assignmentId: result.assignmentId }, `Assignment created with ID: ${result.assignmentId}`);
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    // 23505 = a unique-constraint violation. A problem may now be reused across
    // assignments in the same classroom, so the old (classroom, problem) case is
    // gone; a remaining 23505 means a genuine duplicate (e.g. the same language
    // listed twice for one problem). Surface it as a 409 rather than a 500.
    if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505') {
      logger.info({ fn: functionName }, 'Duplicate key creating assignment');
      res.status(409).json({
        success: false,
        message: 'This assignment contains a duplicate entry. Please check for a repeated problem or language and try again.',
      });
      return;
    }
    logger.error({ fn: functionName, error }, `Error creating assignment: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to create assignment' });
  }
};

export const getAssignmentByIdController = async (req: Request, res: Response): Promise<void> => {
  const functionName = 'getAssignmentByIdController';
  
  try {
    const assignmentId = Number(req.params.assignmentId);
    logger.info({ fn: functionName, assignmentId }, `Received request to fetch assignment ID: ${assignmentId}`);
    
    let assignment;
    let submissions = null;
    
    if (req.user?.role === "student") {
      assignment = await getAssignmentForStudent(assignmentId, req.user.role_id as number);
    } else {
      // Anyone else's assignment looks like one that does not exist.
      const ownerId = Number.isInteger(assignmentId) ? await getAssignmentOwnerInstructorId(assignmentId) : null;
      const allowed = ownerId !== null &&
        (req.user?.role === "admin" || (req.user?.role === "instructor" && ownerId === req.user.role_id));
      if (!allowed) {
        res.status(404).json({ success: false, message: 'Assignment not found' });
        return;
      }
      assignment = await getAssignmentById(assignmentId);
      
      if (req.user?.role === "instructor") {
        submissions = await getSubmissionsByAssignment(assignmentId);
      }
    }
    
    logger.info({ fn: functionName, assignmentId }, `Fetched assignment ID: ${assignmentId}`);
    
    res.status(200).json({
      success: true,
      data: {
        assignment,
        submissions: submissions
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message === ASSIGNMENT_NOT_ACCESSIBLE) {
      logger.warn({ fn: functionName, userId: req.user?.id }, 'Assignment not accessible for this student');
      res.status(404).json({ success: false, message: 'Assignment not found' });
      return;
    }
    logger.error({ fn: functionName, error }, `Error fetching assignment: ${error}`);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch assignment'
    });
  }
};

/**
 * "Preview as student": returns the exact student-facing projection of an
 * assignment (public tests only, instructor fields stripped), authorized by the
 * requesting instructor owning the classroom rather than by enrollment.
 */
export const getAssignmentPreviewController = async (req: Request, res: Response): Promise<void> => {
  const fn = 'getAssignmentPreviewController';
  try {
    if (req.user?.role !== 'instructor') {
      res.status(403).json({ success: false, message: 'Forbidden: instructor role required' });
      return;
    }
    const instructor = await getInstructorByUserId(req.user.id);
    if (!instructor) {
      res.status(401).json({ success: false, message: 'Unauthorized: instructor not identified' });
      return;
    }
    const assignmentId = Number(req.params.assignmentId);
    const assignment = await getAssignmentPreviewForInstructor(assignmentId, instructor.instructor_id);
    res.status(200).json({ success: true, data: { assignment } });
  } catch (error) {
    if (error instanceof Error && error.message === ASSIGNMENT_NOT_ACCESSIBLE) {
      res.status(404).json({ success: false, message: 'Assignment not found' });
      return;
    }
    logger.error({ fn, error }, `Error fetching assignment preview: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to fetch assignment preview' });
  }
};

export const deleteAssignmentController = async (req: Request, res: Response): Promise<void> => {
  const functionName = 'deleteAssignmentController';
  try {
    const assignmentId = Number(req.params.assignmentId);
    logger.info({ fn: functionName, assignmentId }, `Received request to delete assignment ID: ${assignmentId}`);
    await deleteAssignment(assignmentId);
    logger.info({ fn: functionName, assignmentId }, `Deleted assignment ID: ${assignmentId}`);
    res.status(200).json({ success: true, message: 'Assignment deleted successfully' });
  } catch (error) {
    logger.error({ fn: functionName, error }, `Error deleting assignment: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to delete assignment' });
  }
};


export const getAssignmentsController = async (req: Request, res: Response): Promise<void> => {
  const functionName = 'getAssignmentsController';
  try {
    logger.info({ fn: functionName }, 'Received request to fetch assignments.');

    if (!req.user) {
      logger.warn({ fn: functionName }, 'No user information found in request.');
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const instructor = await getInstructorByUserId(req.user?.id);
    if (!instructor) {
      res.status(401).json({ success: false, message: 'Unauthorized: Instructor not identified' });
      return;
    }
    const instructorId = instructor.instructor_id;

    const assignments = await getAssignments(instructorId);
    logger.info(
      { fn: functionName, instructorId },
      `Fetched ${assignments.length} assignments for instructor ID: ${instructorId}`
    );
    res.status(200).json({ success: true, data: assignments });
  } catch (error) {
    logger.error({ fn: functionName, error }, `Error fetching assignments: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to fetch assignments' });
  }
};

export const getRemainingAttemptsController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const fn = "getRemainingAttemptsController";
  logger.info({ fn }, 'Received request to get remaining attempts.');

  try {
    if (!req.user) {
      logger.warn({ fn }, 'Unauthorized: No user information found in request.');
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
    }

    logger.debug(
      { fn, userId: req.user.id, role: req.user.role },
      `Checking user role. User ID: ${req.user.id}, Role: ${req.user.role}`
    );
    if (req.user.role !== "student") {
      
      logger.warn(
        { fn, userId: req.user.id, role: req.user.role },
        `Forbidden: User ${req.user.id} is not a student.`
      );
      res.status(403).json({ success: false, message: "Forbidden: Student role required" });
      return;
    }

    const assignmentId = Number(req.params.assignmentId);
    const studentId = req.user.role_id as number;
    
    logger.info(
      { fn, assignmentId, studentId },
      `Getting remaining attempts for assignment ${assignmentId} and student ${studentId}.`
    );

    if (isNaN(assignmentId) || assignmentId <= 0) {
        logger.warn(
          { fn, rawAssignmentId: req.params.assignmentId },
          `Invalid assignment ID received: ${req.params.assignmentId}`
        );
        res.status(400).json({ success: false, message: 'Invalid assignment ID' });
        logger.debug({ fn }, 'Sent 400 response.');
        return;
    }

    // Optional ?problemId scopes the count to one problem in a multi-problem
    // assignment; omitted falls back to the assignment's primary problem.
    const problemIdRaw = req.query.problemId;
    const problemId = problemIdRaw != null && problemIdRaw !== ''
      ? Number(problemIdRaw) : undefined;

    logger.debug({ fn }, 'Calling getRemainingAttempts model function.');
    const remaining = await getRemainingAttempts(assignmentId, studentId, problemId);
    logger.info(
      { fn, assignmentId, studentId, remaining },
      `Remaining attempts fetched: ${remaining} for assignment ${assignmentId}, student ${studentId}.`
    );

    res.status(200).json({ success: true, data: { remainingAttempts: remaining } });
    logger.debug({ fn }, 'Sent 200 response.');

  } catch (err) {
    logger.error({ fn, error: err }, `Error fetching remaining attempts: ${err}`);

     if (err instanceof Error && err.message === "Assignment not found") {
        res.status(404).json({ success: false, message: err.message });
        logger.debug({ fn }, 'Sent 404 response (Assignment not found).');
     } else {
        res.status(500).json({ success: false, message: "Could not fetch remaining attempts" });
        logger.debug({ fn }, 'Sent 500 response.');
     }
  }
};

export const getMySubmissionController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const fn = "getMySubmissionController";
  logger.info({ fn }, 'Received request to get my submission.');

  try {
    if (!req.user) {
      logger.warn({ fn }, 'Unauthorized: No user information found in request.');
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    if (req.user.role !== "student") {
      logger.warn(
        { fn, userId: req.user.id, role: req.user.role },
        `Forbidden: User ${req.user.id} is not a student.`
      );
      res.status(403).json({ success: false, message: "Forbidden: Student role required" });
      return;
    }

    const assignmentId = Number(req.params.assignmentId);
    const studentId = req.user.role_id as number;
    // Scope to one problem of a multi-problem assignment when asked, so the
    // editor loads the submission for the problem being opened -- not whichever
    // problem the student last submitted.
    const problemIdRaw = Number(req.query.problem);
    const problemId = Number.isInteger(problemIdRaw) && problemIdRaw > 0 ? problemIdRaw : undefined;

    if (isNaN(assignmentId) || assignmentId <= 0) {
      res.status(400).json({ success: false, message: 'Invalid assignment ID' });
      return;
    }

    logger.info(
      { fn, assignmentId, studentId, problemId },
      `Getting submission for assignment ${assignmentId} and student ${studentId}.`
    );

    const submissions = await getSubmissionsByAssignment(assignmentId, studentId, problemId);
    let submission = submissions[0] ?? null;

    if (submission) {
      const releaseInfo = await getAssignmentReleaseInfo(assignmentId);
      const gradesReleased = releaseInfo ? isGradeVisible(releaseInfo) : true;
      submission = {
        ...submission,
        verdict: toStudentVerdict(submission.verdict),
        gradesReleased,
        autoScore: gradesReleased ? submission.autoScore : null,
        manualScore: gradesReleased ? submission.manualScore : null,
        finalScore: gradesReleased ? submission.finalScore : null,
        feedback: gradesReleased ? submission.feedback : undefined,
      };
    }

    res.status(200).json({ success: true, submission });
  } catch (err) {
    logger.error({ fn, error: err }, `Error fetching my submission: ${err}`);
    res.status(500).json({ success: false, message: "Could not fetch submission" });
  }
};

/**
 * Per-problem progress for the signed-in student across one assignment, for the
 * multi-problem overview tracker and the in-editor problem rail. Scores are
 * release-gated per row with isGradeVisible, exactly like getMySubmission.
 */
export const getMyProgressController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const fn = "getMyProgressController";
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }
    if (req.user.role !== "student") {
      res.status(403).json({ success: false, message: "Forbidden: Student role required" });
      return;
    }

    const assignmentId = Number(req.params.assignmentId);
    if (isNaN(assignmentId) || assignmentId <= 0) {
      res.status(400).json({ success: false, message: "Invalid assignment ID" });
      return;
    }

    const studentId = req.user.role_id as number;
    const [rows, releaseInfo] = await Promise.all([
      getStudentAssignmentProgress(assignmentId, studentId),
      getAssignmentReleaseInfo(assignmentId),
    ]);
    const gradesReleased = releaseInfo ? isGradeVisible(releaseInfo) : true;

    const progress = rows.map((r) => {
      // The displayed score follows the same rule as the editor status line:
      // a fully graded submission shows its final score, a system-graded one its
      // auto score, and anything else has no score yet. Then release-gate it.
      const rawScore =
        r.gradingStatus === "graded" ? r.finalScore
        : r.gradingStatus === "system graded" ? r.autoScore
        : null;
      const remainingAttempts =
        r.maxSubmissions === null ? null : Math.max(0, r.maxSubmissions - r.attemptsUsed);
      return {
        problemId: r.problemId,
        submitted: r.submitted,
        passedTests: r.passedTests,
        totalTests: r.totalTests,
        gradingStatus: r.gradingStatus,
        score: gradesReleased ? rawScore : null,
        gradesReleased,
        remainingAttempts,
      };
    });

    res.status(200).json({ success: true, progress });
  } catch (err) {
    logger.error({ fn, error: err }, `Error fetching my progress: ${err}`);
    res.status(500).json({ success: false, message: "Could not fetch progress" });
  }
};

export const releaseGradesController = async (
  req: Request,
  res: Response
): Promise<void> => {
  const fn = "releaseGradesController";
  try {
    if (!req.user || req.user.role !== "instructor") {
      res.status(403).json({ success: false, message: "Forbidden: instructor role required" });
      return;
    }

    const assignmentId = Number(req.params.assignmentId);
    if (isNaN(assignmentId) || assignmentId <= 0) {
      res.status(400).json({ success: false, message: "Invalid assignment ID" });
      return;
    }

    const ownerInstructorId = await getAssignmentOwnerInstructorId(assignmentId);
    if (ownerInstructorId === null) {
      res.status(404).json({ success: false, message: "Assignment not found" });
      return;
    }
    if (ownerInstructorId !== req.user.role_id) {
      logger.warn(
        { fn, assignmentId, userId: req.user.id, roleId: req.user.role_id },
        `Forbidden: instructor ${req.user.role_id} does not own assignment ${assignmentId}`
      );
      res.status(403).json({ success: false, message: "Forbidden: not the owner of this assignment" });
      return;
    }

    const releaseInfo = await getAssignmentReleaseInfo(assignmentId);
    if (!releaseInfo || releaseInfo.grade_release_mode !== "manual") {
      res.status(400).json({
        success: false,
        message: "Grade release is only applicable for assignments set to manual release",
      });
      return;
    }

    const result = await releaseGrades(assignmentId);
    logger.info({ fn, assignmentId }, `Grades released for assignment ${assignmentId}`);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    logger.error({ fn, error: err }, `Error releasing grades: ${err}`);
    res.status(500).json({ success: false, message: "Failed to release grades" });
  }
};

export const getUpcomingDeadlinesController = async (req: Request, res: Response): Promise<void> => {
  const functionName = 'getUpcomingDeadlinesController';
  try {
    logger.info({ fn: functionName }, 'Received request to get upcoming deadlines.');
    
    const hours = req.query.hours ? parseInt(req.query.hours as string) : 24;
    
    if (!req.user?.id) {
      logger.warn({ fn: functionName }, 'User not authenticated');
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const assignments = await getUpcomingDeadlines(req.user.role_id, hours);
    
    logger.info(
      { fn: functionName, userId: req.user.role_id, hours, count: assignments.length },
      `Found ${assignments.length} upcoming assignments within ${hours} hours`
    );
    res.status(200).json({ success: true, data: assignments });
  } catch (error) {
    logger.error({ fn: functionName, error }, `Error fetching upcoming deadlines: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to fetch upcoming deadlines' });
  }
};