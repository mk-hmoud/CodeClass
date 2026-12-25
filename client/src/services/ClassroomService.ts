import apiClient from './APIclient';
import { Classroom } from '../types/Classroom'


export const createClassroom = async (classroomData: { name: string }): Promise<Classroom> => {
    try {
      const response = await apiClient.post('/classrooms', classroomData);
      return response.data.data as Classroom;
    } catch (error) {
      console.error("Error creating classroom:", error);
      throw error;
    }
};
  
export const getClassroomById = async (classroomId: number): Promise<Classroom> => {
    try {
      const response = await apiClient.get(`/classrooms/${classroomId}`);
      return response.data.data as Classroom;
    } catch (error) {
      console.error(`Error fetching classroom with ID ${classroomId}:`, error);
      throw error;
    }
};
  

export const getClassrooms = async (): Promise<Classroom[]> => {
  const response = await apiClient.get("/classrooms/classrooms");
  return response.data.data;
};

export const joinClassroom = (code: string) => {
    return apiClient.post('/classrooms/join', { code });
};

export interface ImportedCredential {
  first_name: string;
  last_name: string;
  student_number: string;
  email: string;
  password: string;
}

export interface ImportStudentsResult {
  credentials: ImportedCredential[];
  createdCount: number;
  alreadyExisted: number;
  newlyEnrolled: number;
  total: number;
}

/** Instructor-driven onboarding: create any missing <student_number> accounts and
 *  enrol everyone in the roster into this classroom. Returns one-time credentials
 *  for the accounts that were created. */
export const importClassroomStudents = async (
  classroomId: number,
  students: { first_name: string; last_name: string; student_number: string }[]
): Promise<ImportStudentsResult> => {
  const response = await apiClient.post(`/classrooms/${classroomId}/students/import`, { students });
  return response.data.data as ImportStudentsResult;
};

/** Re-issue a one-time password for a student in this classroom. Returns the new
 *  password once (only the hash is stored server-side). */
export const resetClassroomStudentPassword = async (
  classroomId: number,
  email: string
): Promise<{ email: string; password: string }> => {
  const response = await apiClient.post(`/classrooms/${classroomId}/students/reset-password`, { email });
  return response.data.data as { email: string; password: string };
};


export const deleteClassroom = (classroomId: number) => {
    return apiClient.delete(`/classrooms/${classroomId}`);
};

export async function toggleClassroomStatus(classroomId: number) {
  const res = await apiClient.post(`/classrooms/${classroomId}/toggle-status`);
  return res.data.data.status as "active" | "archived";
}