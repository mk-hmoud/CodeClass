import { api } from './APIclient';
import { RosterRow } from '@/lib/roster';

export interface UserSummary {
  user_id: number;
  email: string;
  first_name: string | null;
  last_name: string | null;
  role: 'admin' | 'instructor' | 'student';
  created_at: string;
}

export interface ClassroomSummary {
  classroom_id: number;
  classroom_name: string;
  classroom_code: string;
  status: 'active' | 'archived';
  instructor_email: string;
  instructor_name: string;
  student_count: string;
  assignment_count: string;
}

export interface PlatformCounts {
  totalUsers: number;
  totalClassrooms: number;
  activeClassrooms: number;
  totalSubmissions: number;
}

/** One generated password, returned once by the server and never recoverable. */
export interface StudentCredential {
  first_name: string;
  last_name: string;
  student_number: string;
  email: string;
  password: string;
}

export const fetchAllUsers = () => api.get<UserSummary[]>('/admin/users');
export const deleteUser = (userId: number) => api.delete(`/admin/users/${userId}`);

/** The first word of `name` becomes the first name. */
export const adminCreateUser = ({ name, ...account }: { name: string; email: string; password: string; role: string }) => {
  const [first_name, ...rest] = name.trim().split(' ');
  return api.post('/admin/users', { ...account, first_name, last_name: rest.join(' ') });
};

export const adminChangeUserPassword = (userId: number, newPassword: string) =>
  api.put(`/admin/users/${userId}/password`, { newPassword });

/** `skipped`: the addresses that already had an account. */
export const adminBulkCreateUsers = (students: RosterRow[]) =>
  api.post<{ credentials: StudentCredential[]; skipped: string[] }>('/admin/users/bulk', { students });

/** `notFound`: the addresses without an account. */
export const adminResetStudentPasswords = (students: RosterRow[]) =>
  api.post<{ credentials: StudentCredential[]; notFound: string[] }>('/admin/users/reset-passwords', { students });

export const fetchAllClassroomsAdmin = () => api.get<ClassroomSummary[]>('/admin/classrooms');
export const deleteClassroomAdmin = (classroomId: number) => api.delete(`/admin/classrooms/${classroomId}`);

/** `notFound`: how many of the emails have no student account. */
export const adminBulkEnrollStudents = (classroomId: number, emails: string[]) =>
  api.post<{ enrolled: number; notFound: number }>(`/admin/classrooms/${classroomId}/enroll-bulk`, { emails });

export const fetchPlatformAnalytics = () => api.get<PlatformCounts>('/admin/analytics');

export const getMaintenanceStatus = async () => (await api.get<{ enabled: boolean }>('/admin/maintenance')).enabled;
export const setMaintenanceStatus = async (enabled: boolean) =>
  (await api.put<{ enabled: boolean }>('/admin/maintenance', { enabled })).enabled;

/** Which addresses count as the labs, for labs-only assignments. */
export interface LabLimit {
  networks: string[];
  /** Off: students elsewhere are recorded, not refused. */
  enforced: boolean;
}
export interface LabAccess extends LabLimit {
  yourAddress: string;
  /** Where students opened labs-only assignments from in the last 90 days. */
  visits: { address: string; students: number; lastSeen: string; inLabs: boolean }[];
}
export const fetchLabAccess = () => api.get<LabAccess>('/admin/lab-access');
export const saveLabLimit = (limit: LabLimit) => api.put<LabLimit>('/admin/lab-access', limit);
