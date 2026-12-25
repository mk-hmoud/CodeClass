import { api } from './APIclient';
import { AttendanceReportRow, AttendanceStatus, LabSession } from '../types/Attendance';

export const findOrCreateSession = (classroomId: number, sessionDate: string, groupId: number | null) =>
  api.post<LabSession>('/attendance/sessions', { classroomId, groupId, sessionDate });

export const saveAttendance = (sessionId: number, records: { studentId: number; status: AttendanceStatus }[]) =>
  api.put(`/attendance/sessions/${sessionId}`, { records });

export const listSessions = (classroomId: number, groupId?: number) =>
  api.get<LabSession[]>(`/attendance/classrooms/${classroomId}/sessions`, { groupId });

export const getAttendanceReport = (assignmentId: number, sessionId: number) =>
  api.get<AttendanceReportRow[]>(`/attendance/report/${assignmentId}`, { sessionId });
