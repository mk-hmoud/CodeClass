import logger from '../config/logger';
import { Request, Response } from 'express';
import { 
  createClassroom, 
  getInstructorClassroomById, 
  getStudentClassroomById, 
  getInstructorClassrooms, 
  getStudentClassrooms, 
  deleteClassroom,
  joinClassroom,
  toggleClassroomStatus,
  isStudentInClassroom
} from '../models/ClassroomModel';
import { getInstructorByUserId, getInstructorIdByClassroom, Instructor } from '../models/InstructorModel';
import { getStudentByUserId, Student } from '../models/StudentModel';
import { Classroom } from "../types";
import { randomInt } from 'crypto';
import bcrypt from 'bcrypt';
import { generateStudentPassword } from '../utils/password';
import { bulkCreateStudents, bulkEnrollToClassroom, resetStudentPasswords } from '../models/AdminModel';
import { getClassroomInstructorId } from '../models/GroupModel';
import { isStudentEnrolledInClassroom, wasAccountCreatedByInstructor } from '../models/ClassroomModel';

// Student logins are always <student_number>@<domain>; instructors never set an
// arbitrary email, so account creation here can only ever mint student accounts
// in this one namespace.
const STUDENT_EMAIL_DOMAIN = 'eul.edu.tr';


export const createClassroomController = async (req: Request, res: Response): Promise<void> => {
  const functionName = 'createClassroomController';
  try {
    logger.info({ fn: functionName }, 'Received request to create classroom.');

    if (!req.user) {
      logger.warn({ fn: functionName }, 'No user information found in request.');
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const instructor: Instructor | null = await getInstructorByUserId(req.user.id);
    if (!instructor) {
      logger.warn({ fn: functionName, userId: req.user.id }, 'Unauthorized user, cannot create classroom.');
      res.status(401).json({ success: false, message: 'Unauthorized: Instructor not identified' });
      return;
    }

    const { name } = req.body;
    if (!name) {
      res.status(400).json({ success: false, message: 'Classroom name is required' });
      return;
    }
    
    const classroom_code = generateClassroomCode();
    logger.debug({ fn: functionName, classroom_code }, `Generated code for the classroom is ${classroom_code}`);

    const classroomData: Omit<Classroom, 'id' | 'created_at'> = {
      name: name,
      code: classroom_code,
      instructor: String(instructor.instructor_id),
      announcements: [],
      discussions: [],
      active: true,
      completion: 0,
    };

    const result = await createClassroom(classroomData);
    logger.info({ fn: functionName, classroomId: result.id }, `Classroom created with ID: ${result.id}`);
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    logger.error({ fn: functionName, error }, `Error creating classroom: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to create classroom' });
  }
};

function generateClassroomCode(length: number = 6): string {
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    const randomIndex = randomInt(charset.length);
    code += charset[randomIndex];
  }
  return code;
}

export const getClassroomByIdController = async (req: Request, res: Response): Promise<void> => {
  const functionName = "getClassroomByIdController";
  try {
    const classroomId = Number(req.params.classroomId);
    logger.info({ fn: functionName, classroomId }, `Received request for classroom ID: ${classroomId}`);

    if (!req.user) {
      logger.warn({ fn: functionName }, 'No user information found in request.');
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }
    
    const role = req.user.role;
    logger.debug(
      { fn: functionName, userId: req.user.id, role: role },
      `User ID ${req.user.id} has role: ${role}`
    );

    let classroom;
    // A classroom the caller has no part in looks like one that does not exist.
    const allowed = Number.isInteger(classroomId) && (
      role === "instructor" ? (await getClassroomInstructorId(classroomId)) === req.user.role_id
      : role === "student" ? await isStudentInClassroom(classroomId, req.user.role_id)
      : false
    );
    if (!allowed) {
      res.status(404).json({ success: false, message: "Classroom not found" });
      return;
    }

    if (role === "instructor") {
      classroom = await getInstructorClassroomById(classroomId);
    } else if (role === "student") {
      classroom = await getStudentClassroomById(classroomId, req.user.role_id);
    } else {
      throw new Error("Invalid user role");
    }
    logger.info({ fn: functionName, classroomId }, `Fetched classroom ID: ${classroomId} successfully`);
    res.status(200).json({ success: true, data: classroom });
  } catch (error) {
    logger.error({ fn: functionName, error }, `Error fetching classroom: ${error}`);
    res.status(500).json({ success: false, message: "Failed to fetch classroom" });
  }
};

export const getClassroomsController = async (req: Request, res: Response): Promise<void> => {
  const functionName = 'getClassroomsController';
  try {
    logger.info({ fn: functionName }, 'Received request to fetch classrooms');

    if (!req.user) {
      logger.warn({ fn: functionName }, 'No user information found in request.');
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const role = req.user.role;
    logger.debug(
      { fn: functionName, role: req.user.role, role_id: req.user.role_id },
      `User's role is ${req.user.role} has role id: ${req.user.role_id}`
    );

    let classrooms: Classroom[] = [];

    if (role === "instructor") {
      classrooms = await getInstructorClassrooms(req.user.role_id!);
      logger.info(
        { fn: functionName, role: 'instructor', role_id: req.user.role_id, count: classrooms.length },
        `Fetched ${classrooms.length} instructor classrooms`
      );
    } else if (role === "student") {
      classrooms = await getStudentClassrooms(req.user.role_id!);
      logger.info(
        { fn: functionName, role: 'student', role_id: req.user.role_id, count: classrooms.length },
        `Fetched ${classrooms.length} student classrooms`
      );
    } else {
      
      logger.warn(
        { fn: functionName, role },
        `User role ${role} is not recognized for fetching classrooms`
      );
      res.status(400).json({ success: false, message: 'Invalid user role' });
      return;
    }

    res.status(200).json({ success: true, data: classrooms });
  } catch (error) {
    logger.error({ fn: functionName, error }, `Error fetching classrooms: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to fetch classrooms' });
  }
};

export const deleteClassroomController = async (req: Request, res: Response): Promise<void> => {
  const functionName = 'deleteClassroomController';
  try {
    const classroomId = Number(req.params.classroomId);
    logger.info(
      { fn: functionName, classroomId },
      `Received request to delete classroom ID: ${classroomId}`
    );
    
    if (!req.user) {
      logger.warn({ fn: functionName }, 'No user information found in request.');
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    if (req.user.role !== "instructor") {
      res.status(401).json({ success: false, message: 'Unauthorized: User is not an instructor' });
      return;
    }

    const classroom_instructor = await getInstructorIdByClassroom(classroomId);
    if (!classroom_instructor) {
      res.status(404).json({ success: false, message: 'Classroom not found' });
      return;
    }

    if (req.user.role_id !== classroom_instructor) {
      res.status(403).json({ success: false, message: 'Forbidden: You are not authorized to delete this classroom' });
      return;
    }

    await deleteClassroom(classroomId);
    logger.info({ fn: functionName, classroomId }, `Deleted classroom ID: ${classroomId}`);
    res.status(200).json({ success: true, message: 'Classroom deleted successfully' });
  } catch (error) {
    logger.error({ fn: functionName, error }, `Error deleting classroom: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to delete classroom' });
  }
};

export const joinClassroomController = async (req: Request, res: Response): Promise<void> => {
  const functionName = 'joinClassroomController';
  try {
    logger.info({ fn: functionName }, 'Received request to join classroom.');

    if (!req.user) {
      logger.warn({ fn: functionName }, 'No user in request.');
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const student: Student | null = await getStudentByUserId(req.user.id);
    if (!student) {
      logger.warn(
        { fn: functionName, userId: req.user.id },
        `User ${req.user.id} is not a student.`
      );
      res.status(401).json({ success: false, message: 'Unauthorized: Not a student' });
      return;
    }

    const { code }  = req.body;
    logger.debug({ fn: functionName, code }, `Classroom code received is ${code}`);
    if (typeof code !== 'string' || !code.trim()) {
      res.status(400).json({ success: false, message: 'Classroom code is required' });
      return;
    }

    await joinClassroom(req.user.role_id, code.trim().toUpperCase());

    logger.info(
      { fn: functionName, studentId: student.student_id, code },
      `Student ${student.student_id} joined classroom with code ${code}.`
    );
    res.status(201).json({ success: true, message: 'Enrolled successfully' });
  } catch (error: any) {
    logger.error(
      { fn: functionName, errorMessage: error.message },
      `Error in joinClassroom: ${error.message}`
    );
    if (error.message === 'INVALID_CODE') {
      res.status(400).json({ success: false, message: 'Invalid classroom code' });
    } else if (error.message === 'CLASS_ARCHIVED') {
      res.status(403).json({ success: false, message: 'This class is archived and no longer accepts new students' });
    } else if (error.message === 'ALREADY_ENROLLED') {
      res.status(409).json({ success: false, message: 'Already enrolled in this classroom' });
    } else {
      res.status(500).json({ success: false, message: 'Failed to join classroom' });
    }
    return;
  }
};

/**
 * Instructor-driven student onboarding, scoped to the instructor's own
 * classroom. For each roster row it creates the <student_number>@domain account
 * if it does not exist (student role, generated one-time password) and enrolls
 * the student -- new or pre-existing -- into this classroom. Returns the
 * one-time credentials for the accounts it created, for the instructor to hand
 * out. Removes the admin from routine onboarding without letting instructors
 * mint non-student accounts or set arbitrary emails.
 */
export const importClassroomStudentsController = async (req: Request, res: Response): Promise<void> => {
  const fn = 'importClassroomStudentsController';
  try {
    if (!req.user || req.user.role !== 'instructor' || !req.user.role_id) {
      res.status(403).json({ success: false, message: 'Forbidden: instructor role required' });
      return;
    }
    const classroomId = Number(req.params.classroomId);
    const ownerId = await getClassroomInstructorId(classroomId);
    if (ownerId === null || ownerId !== req.user.role_id) {
      res.status(403).json({ success: false, message: 'Forbidden: not the owner of this classroom' });
      return;
    }

    const rows = Array.isArray(req.body.students) ? req.body.students : [];
    const seen = new Set<string>();
    const candidates = rows
      .filter((s: any) => s?.first_name && s?.last_name && s?.student_number)
      .map((s: any) => ({
        email: `${String(s.student_number).trim()}@${STUDENT_EMAIL_DOMAIN}`,
        firstName: String(s.first_name).trim(),
        lastName: String(s.last_name).trim(),
        studentNumber: String(s.student_number).trim(),
        // One-time password, returned once below and never recoverable (only the
        // hash is stored). Reused per student; an existing student keeps theirs.
        password: generateStudentPassword(),
      }))
      // Drop rows duplicated within the same upload.
      .filter((c: { email: string }) => (seen.has(c.email) ? false : (seen.add(c.email), true)));

    if (candidates.length === 0) {
      res.status(400).json({ success: false, message: 'No valid students to import. Each row needs first_name, last_name and student_number.' });
      return;
    }

    const hashes = await Promise.all(candidates.map((c: { password: string }) => bcrypt.hash(c.password, 10)));
    const createResult = await bulkCreateStudents(
      candidates.map((c: any, i: number) => ({
        email: c.email,
        passwordHash: hashes[i],
        firstName: c.firstName,
        lastName: c.lastName,
      })),
      req.user.role_id
    );

    // Enroll every student in the upload -- the ones just created and the ones
    // that already existed -- into this classroom (idempotent).
    const enrollResult = await bulkEnrollToClassroom(classroomId, candidates.map((c: { email: string }) => c.email));

    const createdSet = new Set(createResult.imported);
    const credentials = candidates
      .filter((c: { email: string }) => createdSet.has(c.email))
      .map((c: any) => ({
        first_name: c.firstName,
        last_name: c.lastName,
        student_number: c.studentNumber,
        email: c.email,
        password: c.password,
      }));

    logger.info(
      { fn, classroomId, instructorId: req.user.role_id, created: credentials.length, enrolled: enrollResult.enrolled },
      `Instructor ${req.user.role_id} imported students into classroom ${classroomId}`
    );

    res.status(200).json({
      success: true,
      message: `Created ${credentials.length} new account(s); enrolled ${enrollResult.enrolled} into the class.`,
      data: {
        credentials, // new accounts only, with one-time passwords
        createdCount: credentials.length,
        alreadyExisted: createResult.skipped.length,
        newlyEnrolled: enrollResult.enrolled,
        total: candidates.length,
      },
    });
  } catch (error) {
    logger.error({ fn, error }, `Error importing classroom students: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to import students.' });
  }
};

/**
 * Re-issue a one-time password for a student in the instructor's own classroom.
 * The student must be enrolled here AND the account must be one this instructor
 * created: enrollment alone proves nothing, because an instructor can enroll any
 * existing account by importing its student number. Everyone else's password is
 * the admin's to reset. Returns the new password once (only the hash is stored).
 */
export const resetClassroomStudentPasswordController = async (req: Request, res: Response): Promise<void> => {
  const fn = 'resetClassroomStudentPasswordController';
  try {
    if (!req.user || req.user.role !== 'instructor' || !req.user.role_id) {
      res.status(403).json({ success: false, message: 'Forbidden: instructor role required' });
      return;
    }
    const classroomId = Number(req.params.classroomId);
    const ownerId = await getClassroomInstructorId(classroomId);
    if (ownerId === null || ownerId !== req.user.role_id) {
      res.status(403).json({ success: false, message: 'Forbidden: not the owner of this classroom' });
      return;
    }

    const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
    if (!email) {
      res.status(400).json({ success: false, message: 'A student email is required.' });
      return;
    }

    if (!(await isStudentEnrolledInClassroom(classroomId, email))) {
      res.status(404).json({ success: false, message: 'That student is not enrolled in this classroom.' });
      return;
    }

    if (!(await wasAccountCreatedByInstructor(email, req.user.role_id))) {
      logger.warn({ fn, classroomId, instructorId: req.user.role_id }, 'Password re-issue refused: account not created by this instructor');
      res.status(403).json({
        success: false,
        message: 'You can only re-issue passwords for accounts you created. Please ask an admin to reset this one.',
      });
      return;
    }

    const password = generateStudentPassword();
    const passwordHash = await bcrypt.hash(password, 10);
    const result = await resetStudentPasswords([{ email, passwordHash }]);
    if (result.updated.length === 0) {
      res.status(404).json({ success: false, message: 'No student account found for that email.' });
      return;
    }

    logger.info({ fn, classroomId, instructorId: req.user.role_id, email }, `Instructor reset password for ${email}`);
    res.status(200).json({ success: true, message: 'Password re-issued.', data: { email, password } });
  } catch (error) {
    logger.error({ fn, error }, `Error resetting student password: ${error}`);
    res.status(500).json({ success: false, message: 'Failed to reset the password.' });
  }
};

export const toggleClassroomStatusController = async (req: Request, res: Response) => {
  const fn = 'toggleClassroomStatus';
  try {
    const classroomId = Number(req.params.classroomId);
    logger.info({ fn, classroomId }, `Toggling status for classroom ${classroomId}`);
    const newStatus = await toggleClassroomStatus(classroomId);
    logger.info({ fn, classroomId, newStatus }, `Classroom ${classroomId} is now ${newStatus}`);
    res.json({ success: true, data: { classroomId, status: newStatus } });
  } catch (err) {
    logger.error({ fn, error: err }, `Error toggling: ${err}`);
    res.status(500).json({ success: false, message: 'Failed to toggle classroom status' });
  }
};