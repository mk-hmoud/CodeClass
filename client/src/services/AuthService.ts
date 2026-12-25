import apiClient from './APIclient';
import { apiErrorMessage } from "@/lib/apiError";
import { clearAllCodeDrafts } from '@/utils/CodeDraftManager';
import { decodeToken } from '@/lib/authToken';

interface LoginCredentials {
  email: string;
  password: string;
}

export const MUST_CHANGE_PASSWORD_KEY = "mustChangePassword";
/** Fired when the API refuses a request because a password change is pending. */
export const PASSWORD_CHANGE_REQUIRED_EVENT = "password-change-required";

interface SignedInUser {
  id: number;
  email: string;
  role: "admin" | "instructor" | "student";
  name?: string;
  mustChangePassword?: boolean;
}

type AuthResponse = { success: true; user: SignedInUser } | { success: false; message: string };

export const loginUser = async ({
  email,
  password,
}: LoginCredentials): Promise<AuthResponse> => {
  try {
    const response = await apiClient.post('/auth/login', {
      email,
      password,
    });

    const data = response.data;

    if (data.token) {
      localStorage.setItem("token", data.token);
    }
    // The gate also re-opens on a 403 from the API, so this is a convenience
    // for the first render after login rather than the source of truth.
    if (data.user?.mustChangePassword) {
      localStorage.setItem(MUST_CHANGE_PASSWORD_KEY, "1");
    } else {
      localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
    }

    return { success: true, user: data.user };
  } catch (error) {
    console.error("Login error:", error);
    return {
      success: false,
      message: apiErrorMessage(error, "Network error occurred"),
    };
  }
};

export const logout = (): void => {
  localStorage.removeItem("token");
  localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
  // Shared lab machines: do not leave this student's drafts for the next one.
  clearAllCodeDrafts();
};

export const getCurrentUser = () => {
  const user = decodeToken(localStorage.getItem("token"));
  return { user, isAuthenticated: user !== null };
};

export const isAuthenticated = (): boolean => {
  return getCurrentUser().isAuthenticated;
};

/**
 * Replaces the signed-in user's own password. On success the server returns a
 * token minted without the forced-change claim; swapping it in is what
 * actually lifts the API-level block, so the caller must not skip it.
 */
export const changeOwnPassword = async (
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; message: string }> => {
  try {
    const response = await apiClient.post("/auth/change-password", { currentPassword, newPassword });
    if (response.data.token) {
      localStorage.setItem("token", response.data.token);
    }
    localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
    return { success: true, message: response.data.message || "Password updated" };
  } catch (error) {
    return { success: false, message: apiErrorMessage(error, "Network error occurred") };
  }
};
