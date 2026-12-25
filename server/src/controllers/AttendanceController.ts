import { assertOwner } from '../middleware/OwnershipMiddleware';
import {
  findOrCreateSession,
  getAssignmentClassroomId,
  getAttendanceReport,
  getSessionById,
  listSessions,
  saveAttendance,
} from '../models/AttendanceModel';
import { attendance, labSession } from '../schemas/classroom';
import { badRequest, notFound } from '../utils/errors';
import { handler } from '../utils/handler';
import { bodyOf, parseId } from '../utils/input';

export const findOrCreateSessionController = handler('Failed to load session', async (req, res) => {
  const { classroomId, groupId, sessionDate } = bodyOf(req, labSession);
  await assertOwner(req, 'classroom', classroomId);
  const session = await findOrCreateSession(classroomId, groupId ?? null, sessionDate);
  res.json({ success: true, data: session });
});

export const saveAttendanceController = handler('Failed to save attendance', async (req, res) => {
  await saveAttendance(Number(req.params.sessionId), bodyOf(req, attendance).records);
  res.json({ success: true, message: 'Attendance saved successfully' });
});

export const listSessionsController = handler('Failed to list sessions', async (req, res) => {
  const groupId = req.query.groupId ? parseId(req.query.groupId, 'group') : undefined;
  res.json({ success: true, data: await listSessions(Number(req.params.classroomId), groupId) });
});

export const getAttendanceReportController = handler('Failed to build report', async (req, res) => {
  if (!req.query.sessionId) throw badRequest('sessionId is required');
  const sessionId = await assertOwner(req, 'lab session', req.query.sessionId);
  const assignmentId = parseId(req.params.assignmentId, 'assignment');
  const session = await getSessionById(sessionId);
  if ((await getAssignmentClassroomId(assignmentId)) !== session?.classroomId) {
    throw notFound('Assignment not found in this classroom');
  }
  res.json({ success: true, data: await getAttendanceReport(assignmentId, sessionId) });
});
