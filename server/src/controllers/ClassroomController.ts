import { randomInt } from 'crypto';
import logger from '../config/logger';
import bcrypt from 'bcrypt';
import { assertOwner } from '../middleware/OwnershipMiddleware';
import { bulkCreateStudents, bulkEnrollToClassroom, resetStudentPasswords } from '../models/AdminModel';
import {
  createClassroom,
  deleteClassroom,
  getInstructorClassroomById,
  getInstructorClassrooms,
  getStudentClassroomById,
  getStudentClassrooms,
  isStudentEnrolledInClassroom,
  isStudentInClassroom,
  joinClassroom,
  removeStudent,
  toggleClassroomStatus,
  wasAccountCreatedByInstructor,
} from '../models/ClassroomModel';
import { joinCode, newClassroom, studentList, studentToReset } from '../schemas/classroom';
import { badRequest, forbidden, notFound } from '../utils/errors';
import { handler } from '../utils/handler';
import { bodyOf, parseId } from '../utils/input';
import { generateStudentPassword } from '../utils/password';
import { accountsFrom, credentialsFor, withHashes } from '../utils/roster';

const CODE_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const generateClassroomCode = (): string =>
  Array.from({ length: 6 }, () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]).join('');

export const createClassroomController = handler('Failed to create classroom', async (req, res) => {
  const { name } = bodyOf(req, newClassroom);
  const classroom = await createClassroom({
    name,
    code: generateClassroomCode(),
    instructor: String(req.user!.role_id),
    announcements: [],
    discussions: [],
    active: true,
    completion: 0,
  });
  logger.info({ fn: 'createClassroom', classroomId: classroom.id }, `Classroom created with ID: ${classroom.id}`);
  res.status(201).json({ success: true, data: classroom });
});

export const getClassroomByIdController = handler('Failed to fetch classroom', async (req, res) => {
  const user = req.user!;
  const classroomId = parseId(req.params.classroomId, 'classroom');
  if (user.role === 'student') {
    // A class the student is not in looks like one that does not exist.
    if (!(await isStudentInClassroom(classroomId, user.role_id))) throw notFound('Classroom not found');
    res.json({ success: true, data: await getStudentClassroomById(classroomId, user.role_id) });
    return;
  }
  await assertOwner(req, 'classroom', classroomId);
  res.json({ success: true, data: await getInstructorClassroomById(classroomId) });
});

export const getClassroomsController = handler('Failed to fetch classrooms', async (req, res) => {
  const user = req.user!;
  const classrooms = user.role === 'student'
    ? await getStudentClassrooms(user.role_id)
    : await getInstructorClassrooms(user.role_id);
  res.json({ success: true, data: classrooms });
});

export const deleteClassroomController = handler('Failed to delete classroom', async (req, res) => {
  const classroomId = Number(req.params.classroomId);
  await deleteClassroom(classroomId);
  logger.info({ fn: 'deleteClassroom', classroomId }, `Deleted classroom ID: ${classroomId}`);
  res.json({ success: true, message: 'Classroom deleted successfully' });
});

export const joinClassroomController = handler('Failed to join classroom', async (req, res) => {
  const { code } = bodyOf(req, joinCode);
  const studentId = req.user!.role_id;
  await joinClassroom(studentId, code);
  logger.info({ fn: 'joinClassroom', studentId, code }, `Student ${studentId} joined classroom with code ${code}.`);
  res.status(201).json({ success: true, message: 'Enrolled successfully' });
});

/**
 * Instructor-driven student onboarding, scoped to the instructor's own
 * classroom. For each roster row it creates the <student_number>@domain account
 * if it does not exist (student role, generated one-time password) and enrolls
 * the student -- new or pre-existing -- into this classroom. Returns the
 * one-time credentials for the accounts it created, for the instructor to hand
 * out. Removes the admin from routine onboarding without letting instructors
 * mint non-student accounts or set arbitrary emails.
 */
export const importClassroomStudentsController = handler('Failed to import students.', async (req, res) => {
  const classroomId = Number(req.params.classroomId);
  const instructorId = req.user!.role_id;

  // The first of several rows for the same student counts.
  const byEmail = new Map(accountsFrom(bodyOf(req, studentList).students, { namesRequired: true }).reverse().map((a) => [a.email, a]));
  const accounts = [...byEmail.values()].reverse();
  if (accounts.length === 0) {
    throw badRequest('No valid students to import. Each row needs first_name, last_name and student_number.');
  }

  const created = await bulkCreateStudents(await withHashes(accounts), instructorId);
  // Everyone in the upload is enrolled, whether the account is new or not.
  const { enrolled } = await bulkEnrollToClassroom(classroomId, accounts.map((a) => a.email));
  const credentials = credentialsFor(accounts, created.imported);

  logger.info(
    { fn: 'importClassroomStudents', classroomId, instructorId, created: credentials.length, enrolled },
    `Instructor ${instructorId} imported students into classroom ${classroomId}`
  );
  res.json({
    success: true,
    message: `Created ${credentials.length} new account(s); enrolled ${enrolled} into the class.`,
    data: {
      credentials,
      createdCount: credentials.length,
      alreadyExisted: created.skipped.length,
      newlyEnrolled: enrolled,
      total: accounts.length,
    },
  });
});

/**
 * Re-issue a one-time password for a student in the instructor's own classroom.
 * The student must be enrolled here AND the account must be one this instructor
 * created: enrollment alone proves nothing, because an instructor can enroll any
 * existing account by importing its student number. Everyone else's password is
 * the admin's to reset. Returns the new password once (only the hash is stored).
 */
export const resetClassroomStudentPasswordController = handler('Failed to reset the password.', async (req, res) => {
  const fn = 'resetClassroomStudentPassword';
  const classroomId = Number(req.params.classroomId);
  const instructorId = req.user!.role_id;
  const { email } = bodyOf(req, studentToReset);
  if (!(await isStudentEnrolledInClassroom(classroomId, email))) {
    throw notFound('That student is not enrolled in this classroom.');
  }
  if (!(await wasAccountCreatedByInstructor(email, instructorId))) {
    logger.warn({ fn, classroomId, instructorId }, 'Password re-issue refused: account not created by this instructor');
    throw forbidden('You can only re-issue passwords for accounts you created. Please ask an admin to reset this one.');
  }

  const password = generateStudentPassword();
  const { updated } = await resetStudentPasswords([{ email, passwordHash: await bcrypt.hash(password, 10) }]);
  if (updated.length === 0) throw notFound('No student account found for that email.');

  logger.info({ fn, classroomId, instructorId, email }, `Instructor reset password for ${email}`);
  res.json({ success: true, message: 'Password re-issued.', data: { email, password } });
});

export const toggleClassroomStatusController = handler('Failed to toggle classroom status', async (req, res) => {
  const classroomId = Number(req.params.classroomId);
  const status = await toggleClassroomStatus(classroomId);
  logger.info({ fn: 'toggleClassroomStatus', classroomId, status }, `Classroom ${classroomId} is now ${status}`);
  res.json({ success: true, data: { classroomId, status } });
});

export const removeClassroomStudentController = handler('Failed to remove the student', async (req, res) => {
  const classroomId = parseId(req.params.classroomId, 'classroom');
  const studentId = parseId(req.params.studentId, 'student');
  await removeStudent(classroomId, studentId);
  logger.info({ fn: 'removeStudent', classroomId, studentId }, `Student ${studentId} removed from classroom ${classroomId}`);
  res.json({ success: true, message: 'Student removed from the class' });
});
