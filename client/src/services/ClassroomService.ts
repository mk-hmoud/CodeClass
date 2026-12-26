import { api } from './APIclient';
import { StudentCredential } from './AdminService';
import { RosterRow } from '@/lib/roster';
import { Classroom } from '../types/Classroom';

export const createClassroom = (classroom: { name: string }) => api.post<Classroom>('/classrooms', classroom);
export const getClassroomById = (classroomId: number) => api.get<Classroom>(`/classrooms/${classroomId}`);
export const getClassrooms = () => api.get<Classroom[]>('/classrooms/classrooms');
export const joinClassroom = (code: string) => api.post('/classrooms/join', { code });
export const deleteClassroom = (classroomId: number) => api.delete(`/classrooms/${classroomId}`);

export interface ImportStudentsResult {
  credentials: StudentCredential[];
  createdCount: number;
  alreadyExisted: number;
  newlyEnrolled: number;
  total: number;
}

/** Creates the accounts that are missing and enrols everyone on the list in this
 *  class. The one-time passwords of the new accounts come back only here. */
export const importClassroomStudents = (classroomId: number, students: RosterRow[]) =>
  api.post<ImportStudentsResult>(`/classrooms/${classroomId}/students/import`, { students });

/** Gives a student in this class a new one-time password, returned only once. */
export const resetClassroomStudentPassword = (classroomId: number, email: string) =>
  api.post<{ email: string; password: string }>(`/classrooms/${classroomId}/students/reset-password`, { email });

/** Takes a student out of the class. What they submitted stays. */
export const removeClassroomStudent = (classroomId: number, studentId: number) => api.delete(`/classrooms/${classroomId}/students/${studentId}`);

export const toggleClassroomStatus = async (classroomId: number) =>
  (await api.post<{ status: 'active' | 'archived' }>(`/classrooms/${classroomId}/toggle-status`)).status;
