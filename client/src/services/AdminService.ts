import apiClient from './APIclient';
import { RosterRow } from '@/lib/roster';
import { apiErrorMessage } from "@/lib/apiError";

export interface UserSummary {
  user_id: number;
  email: string;
  first_name: string | null;
  last_name: string | null;
  role: 'admin' | 'instructor' | 'student';
  created_at: string;
}

export const fetchAllUsers = async (): Promise<UserSummary[]> => {
  const response = await apiClient.get('/admin/users');
  return response.data.users ?? [];
};

export const deleteUser = async (userId: number): Promise<void> => {
  await apiClient.delete(`/admin/users/${userId}`);
};

export const adminCreateUser = async (data: { name: string; email: string; password: string; role: string }): Promise<{ success: boolean; message: string }> => {
  try {
    const nameParts = data.name.trim().split(' ');
    const firstName = nameParts[0];
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

    const response = await apiClient.post('/admin/users', {
      first_name: firstName,
      last_name: lastName,
      email: data.email,
      password: data.password,
      role: data.role,
    });

    return {
      success: true,
      message: response.data.message || "User successfully created",
    };
  } catch (error) {
    console.error("Admin create user error:", error);
    return {
      success: false,
      message: apiErrorMessage(error, "Network error occurred"),
    };
  }
};

export interface ClassroomSummary {
  classroom_id: number;
  classroom_name: string;
  classroom_code: string;
  status: "active" | "archived";
  instructor_email: string;
  instructor_name: string;
  student_count: string;
  assignment_count: string;
}

export const fetchAllClassroomsAdmin = async (): Promise<ClassroomSummary[]> => {
  const response = await apiClient.get('/admin/classrooms');
  return response.data.classrooms ?? [];
};

export const deleteClassroomAdmin = async (id: number): Promise<void> => {
  await apiClient.delete(`/admin/classrooms/${id}`);
};

export interface PlatformCounts {
  totalUsers: number;
  totalClassrooms: number;
  activeClassrooms: number;
  totalSubmissions: number;
}

export const fetchPlatformAnalytics = async (): Promise<PlatformCounts> => {
  const response = await apiClient.get('/admin/analytics');
  return response.data.analytics;
};

export const adminChangeUserPassword = async (userId: number, newPassword: string): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await apiClient.put(`/admin/users/${userId}/password`, { newPassword });
    return {
      success: true,
      message: response.data.message || "Password successfully changed",
    };
  } catch (error) {
    console.error("Change password error:", error);
    return {
      success: false,
      message: apiErrorMessage(error, "Network error occurred"),
    };
  }
};

/** One generated password, returned once by the server and never recoverable. */
export interface StudentCredential {
  first_name: string;
  last_name: string;
  student_number: string;
  email: string;
  password: string;
}

export const adminBulkCreateUsers = async (
  students: RosterRow[]
): Promise<{ success: boolean; message: string; credentials?: StudentCredential[] }> => {
  try {
    const response = await apiClient.post('/admin/users/bulk', { students });
    return {
      success: true,
      message: response.data.message || "Bulk import successful",
      credentials: response.data.data?.credentials ?? [],
    };
  } catch (error) {
    console.error("Admin bulk create users error:", error);
    return {
      success: false,
      message: apiErrorMessage(error, "Network error occurred during bulk import"),
    };
  }
};

export const adminResetStudentPasswords = async (
  students: RosterRow[]
): Promise<{ success: boolean; message: string; credentials?: StudentCredential[] }> => {
  try {
    const response = await apiClient.post('/admin/users/reset-passwords', { students });
    return {
      success: true,
      message: response.data.message || "Passwords reset",
      credentials: response.data.data?.credentials ?? [],
    };
  } catch (error) {
    console.error("Admin reset student passwords error:", error);
    return {
      success: false,
      message: apiErrorMessage(error, "Network error occurred while resetting passwords"),
    };
  }
};

export const adminBulkEnrollStudents = async (classroomId: number, emails: string[]): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await apiClient.post(`/admin/classrooms/${classroomId}/enroll-bulk`, { emails });
    return {
      success: true,
      message: response.data.message || "Bulk enrollment successful",
    };
  } catch (error) {
    console.error("Admin bulk enroll students error:", error);
    return {
      success: false,
      message: apiErrorMessage(error, "Network error occurred during bulk enrollment"),
    };
  }
};

export const getMaintenanceStatus = async (): Promise<boolean> => {
  const response = await apiClient.get('/admin/maintenance');
  return response.data.maintenance_mode ?? false;
};

export const setMaintenanceStatus = async (enabled: boolean): Promise<{ success: boolean; message: string; maintenance_mode?: boolean }> => {
  try {
    const response = await apiClient.put('/admin/maintenance', { enabled });
    return {
      success: true,
      message: response.data.maintenance_mode ? "Maintenance mode enabled" : "Maintenance mode disabled",
      maintenance_mode: response.data.maintenance_mode,
    };
  } catch (error) {
    console.error("Set maintenance status error:", error);
    return {
      success: false,
      message: apiErrorMessage(error, "Network error occurred"),
    };
  }
};
