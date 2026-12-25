import { assertOwner, parseId } from '../middleware/OwnershipMiddleware';
import {
  findOrCreateSession,
  getAssignmentClassroomId,
  getAttendanceReport,
  getSessionById,
  listSessions,
  saveAttendance,
} from '../models/AttendanceModel';
import { badRequest, notFound } from '../utils/errors';
import { handler } from '../utils/handler';

export const findOrCreateSessionController = handler('Failed to load session', async (req, res) => {
  const { classroomId, groupId, sessionDate } = req.body;
  if (!classroomId || !sessionDate) throw badRequest('classroomId and sessionDate are required');
  const ownId = await assertOwner(req, 'classroom', classroomId);
  const session = await findOrCreateSession(ownId, groupId ? Number(groupId) : null, sessionDate);
  res.json({ success: true, data: session });
});

export const saveAttendanceController = handler('Failed to save attendance', async (req, res) => {
  await saveAttendance(Number(req.params.sessionId), Array.isArray(req.body.records) ? req.body.records : []);
  res.json({ success: true, message: 'Attendance saved successfully' });
});

export const listSessionsController = handler('Failed to list sessions', async (req, res) => {
  const groupId = req.query.groupId ? Number(req.query.groupId) : undefined;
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
