import bcrypt from 'bcrypt';
import logger from '../config/logger';
import { parseId } from '../middleware/OwnershipMiddleware';
import {
  bulkCreateStudents,
  bulkEnrollToClassroom,
  deleteClassroomAdmin,
  getAllClassroomsAdmin,
  getAllUsers as fetchAllUsers,
  getPlatformAnalytics,
  resetStudentPasswords,
  updateUserPassword,
} from '../models/AdminModel';
import { createUser as createAuthUser, findUserByEmail } from '../models/AuthModel';
import { getMaintenanceMode, setMaintenanceMode } from '../models/SystemSettingsModel';
import { countClassesTaught, deleteUser as deleteUserModel } from '../models/UserModel';
import { badRequest, conflict } from '../utils/errors';
import { handler } from '../utils/handler';
import { passwordProblem } from '../utils/password';
import { accountsFrom, credentialsFor, withHashes } from '../utils/roster';

export const createUser = handler('An error occurred while creating user', async (req, res) => {
  const { first_name, last_name, email, password, role } = req.body;
  if (!first_name || !email || !password || !['instructor', 'student'].includes(role)) {
    throw badRequest('First name, email, password, and valid role (instructor or student) are required');
  }
  const problem = passwordProblem(password);
  if (problem) throw badRequest(problem);
  if (await findUserByEmail(email)) throw conflict('User with this email already exists');

  const user = await createAuthUser({ first_name, last_name, email, password, role });
  res.status(201).json({
    success: true,
    message: 'User created successfully',
    user: {
      id: user.user_id,
      email: user.email,
      name: `${user.first_name || ''} ${user.last_name || ''}`.trim(),
      role: user.role,
    },
  });
});

export const getAllUsers = handler('An error occurred while fetching users', async (_req, res) => {
  res.json({ success: true, users: await fetchAllUsers() });
});

export const deleteUser = handler('An error occurred while deleting user', async (req, res) => {
  const userId = parseId(req.params.id, 'user');
  const classes = await countClassesTaught(userId);
  if (classes > 0) {
    throw conflict(`This instructor still has ${classes} class${classes === 1 ? '' : 'es'}. Delete ${classes === 1 ? 'it' : 'them'} first; that also deletes the student submissions inside.`);
  }
  await deleteUserModel(userId);
  logger.info({ fn: 'deleteUser', targetUserId: userId }, `Deleted user ${userId}`);
  res.json({ success: true, message: 'User deleted successfully' });
});

export const getAllClassrooms = handler('An error occurred while fetching classrooms', async (_req, res) => {
  res.json({ success: true, classrooms: await getAllClassroomsAdmin() });
});

export const deleteClassroom = handler('An error occurred while deleting classroom', async (req, res) => {
  const classroomId = parseId(req.params.id, 'classroom');
  await deleteClassroomAdmin(classroomId);
  logger.info({ fn: 'deleteClassroom', classroomId }, `Deleted classroom ID: ${classroomId}`);
  res.json({ success: true, message: 'Classroom deleted successfully' });
});

export const getAnalytics = handler('An error occurred while fetching analytics', async (_req, res) => {
  res.json({ success: true, analytics: await getPlatformAnalytics() });
});

export const getMaintenanceStatus = handler('An error occurred while fetching maintenance status', async (_req, res) => {
  res.json({ success: true, maintenance_mode: await getMaintenanceMode() });
});

export const setMaintenanceStatus = handler('An error occurred while updating maintenance status', async (req, res) => {
  const { enabled } = req.body;
  if (typeof enabled !== 'boolean') throw badRequest('enabled must be a boolean');
  await setMaintenanceMode(enabled);
  logger.info({ fn: 'setMaintenanceStatus', enabled, adminId: req.user!.id }, `Maintenance mode set to ${enabled}`);
  res.json({ success: true, maintenance_mode: enabled });
});

export const changeUserPassword = handler('An error occurred while changing password', async (req, res) => {
  const userId = parseId(req.params.id, 'user');
  const { newPassword } = req.body;
  if (!newPassword) throw badRequest('A new password is required');
  const problem = passwordProblem(newPassword);
  if (problem) throw badRequest(problem);

  // Someone else's password is a temporary one: they must replace it.
  await updateUserPassword(userId, await bcrypt.hash(newPassword, 10), userId !== req.user!.id);
  logger.info({ fn: 'changeUserPassword', targetUserId: userId }, `Password set for user ${userId}`);
  res.json({ success: true, message: 'Password updated successfully' });
});

export const bulkCreateUsers = handler('An error occurred during bulk import.', async (req, res) => {
  if (!Array.isArray(req.body.students)) throw badRequest('Invalid data format. Expected an array of students.');
  const accounts = accountsFrom(req.body.students, { namesRequired: true });
  if (accounts.length === 0) throw badRequest('No valid students found to import.');

  const { imported, skipped } = await bulkCreateStudents(await withHashes(accounts));
  logger.info({ fn: 'bulkCreateUsers', imported: imported.length, skipped: skipped.length }, `Imported ${imported.length} student accounts`);
  res.json({
    success: true,
    message: `Import complete. Imported: ${imported.length}, Skipped duplicates: ${skipped.length}`,
    data: { credentials: credentialsFor(accounts, imported), skipped },
  });
});

/** Issues a fresh generated password to students that already exist, and returns the list once. */
export const resetStudentPasswordsController = handler('An error occurred while resetting passwords.', async (req, res) => {
  const { students } = req.body;
  if (!Array.isArray(students) || students.length === 0) throw badRequest('Expected an array of students.');
  const accounts = accountsFrom(students, { namesRequired: false });
  if (accounts.length === 0) throw badRequest('No student numbers found.');

  const { updated, notFound } = await resetStudentPasswords(await withHashes(accounts));
  res.json({
    success: true,
    message: `Passwords reset for ${updated.length} student${updated.length === 1 ? '' : 's'}.` +
      (notFound.length > 0 ? ` ${notFound.length} had no account.` : ''),
    data: { credentials: credentialsFor(accounts, updated), notFound },
  });
});

export const bulkEnrollStudents = handler('An error occurred during bulk enrollment.', async (req, res) => {
  const classroomId = parseId(req.params.id, 'classroom');
  const { emails } = req.body;
  if (!Array.isArray(emails)) throw badRequest('Invalid data format: expected an array of emails.');
  const result = await bulkEnrollToClassroom(classroomId, emails);
  logger.info({ fn: 'bulkEnrollStudents', classroomId, enrolled: result.enrolled }, `Enrolled ${result.enrolled} students in classroom ${classroomId}`);
  res.json({ success: true, message: `Enrollment complete. Enrolled: ${result.enrolled}. Skipped/Not Found: ${result.notFound}` });
});
