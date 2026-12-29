import bcrypt from 'bcrypt';
import logger from '../config/logger';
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
import { getLabLimit, getLabVisits, setLabLimit } from '../models/LabAccessModel';
import { getMaintenanceMode, setMaintenanceMode } from '../models/SystemSettingsModel';
import { countClassesTaught, deleteUser as deleteUserModel } from '../models/UserModel';
import { labLimit, maintenance, newUser, passwordChange } from '../schemas/account';
import { emailList, studentList } from '../schemas/classroom';
import { badRequest, conflict } from '../utils/errors';
import { handler } from '../utils/handler';
import { bodyOf, parseId } from '../utils/input';
import { isInNetworks, plainAddress } from '../utils/networks';
import { accountsFrom, credentialsFor, withHashes } from '../utils/roster';

export const createUser = handler('An error occurred while creating user', async (req, res) => {
  const { first_name, last_name, email, password, role } = bodyOf(req, newUser);
  if (await findUserByEmail(email)) throw conflict('User with this email already exists');

  const user = await createAuthUser({ first_name, last_name: last_name ?? undefined, email, password, role });
  res.status(201).json({
    success: true,
    message: 'User created successfully',
    data: {
      id: user.user_id,
      email: user.email,
      name: `${user.first_name || ''} ${user.last_name || ''}`.trim(),
      role: user.role,
    },
  });
});

export const getAllUsers = handler('An error occurred while fetching users', async (_req, res) => {
  res.json({ success: true, data: await fetchAllUsers() });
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
  res.json({ success: true, data: await getAllClassroomsAdmin() });
});

export const deleteClassroom = handler('An error occurred while deleting classroom', async (req, res) => {
  const classroomId = parseId(req.params.id, 'classroom');
  await deleteClassroomAdmin(classroomId);
  logger.info({ fn: 'deleteClassroom', classroomId }, `Deleted classroom ID: ${classroomId}`);
  res.json({ success: true, message: 'Classroom deleted successfully' });
});

export const getAnalytics = handler('An error occurred while fetching analytics', async (_req, res) => {
  res.json({ success: true, data: await getPlatformAnalytics() });
});

export const getMaintenanceStatus = handler('An error occurred while fetching maintenance status', async (_req, res) => {
  res.json({ success: true, data: { enabled: await getMaintenanceMode() } });
});

export const setMaintenanceStatus = handler('An error occurred while updating maintenance status', async (req, res) => {
  const { enabled } = bodyOf(req, maintenance);
  await setMaintenanceMode(enabled);
  logger.info({ fn: 'setMaintenanceStatus', enabled, adminId: req.user!.id }, `Maintenance mode set to ${enabled}`);
  res.json({ success: true, data: { enabled } });
});

export const getLabAccess = handler('An error occurred while loading the lab settings', async (req, res) => {
  const limit = await getLabLimit();
  const visits = await getLabVisits();
  res.json({
    success: true,
    data: {
      ...limit,
      yourAddress: plainAddress(req.ip),
      visits: visits.map((v) => ({ ...v, inLabs: isInNetworks(v.address, limit.networks) })),
    },
  });
});

export const setLabAccess = handler('An error occurred while saving the lab settings', async (req, res) => {
  const limit = bodyOf(req, labLimit);
  await setLabLimit(limit);
  logger.info({ fn: 'setLabAccess', ...limit, adminId: req.user!.id }, `Lab limit ${limit.enforced ? 'on' : 'off'}, ${limit.networks.length} address(es)`);
  res.json({ success: true, data: limit });
});

export const changeUserPassword = handler('An error occurred while changing password', async (req, res) => {
  const userId = parseId(req.params.id, 'user');
  const { newPassword } = bodyOf(req, passwordChange);

  // Someone else's password is a temporary one: they must replace it.
  await updateUserPassword(userId, await bcrypt.hash(newPassword, 10), userId !== req.user!.id);
  logger.info({ fn: 'changeUserPassword', targetUserId: userId }, `Password set for user ${userId}`);
  res.json({ success: true, message: 'Password updated successfully' });
});

export const bulkCreateUsers = handler('An error occurred during bulk import.', async (req, res) => {
  const accounts = accountsFrom(bodyOf(req, studentList).students, { namesRequired: true });
  if (accounts.length === 0) throw badRequest('No valid students found to import.');

  const { imported, skipped } = await bulkCreateStudents(await withHashes(accounts));
  logger.info({ fn: 'bulkCreateUsers', imported: imported.length, skipped: skipped.length }, `Imported ${imported.length} student accounts`);
  res.json({
    success: true,
    data: { credentials: credentialsFor(accounts, imported), skipped },
  });
});

/** Issues a fresh generated password to students that already exist, and returns the list once. */
export const resetStudentPasswordsController = handler('An error occurred while resetting passwords.', async (req, res) => {
  const { students } = bodyOf(req, studentList);
  const accounts = accountsFrom(students, { namesRequired: false });
  if (accounts.length === 0) throw badRequest('No student numbers found.');

  const { updated, notFound } = await resetStudentPasswords(await withHashes(accounts));
  res.json({
    success: true,
    data: { credentials: credentialsFor(accounts, updated), notFound },
  });
});

export const bulkEnrollStudents = handler('An error occurred during bulk enrollment.', async (req, res) => {
  const classroomId = parseId(req.params.id, 'classroom');
  const { emails } = bodyOf(req, emailList);
  const result = await bulkEnrollToClassroom(classroomId, emails);
  logger.info({ fn: 'bulkEnrollStudents', classroomId, enrolled: result.enrolled }, `Enrolled ${result.enrolled} students in classroom ${classroomId}`);
  res.json({ success: true, data: result });
});
