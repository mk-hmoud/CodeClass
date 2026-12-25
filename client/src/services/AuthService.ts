import { api } from './APIclient';
import { clearAllCodeDrafts } from '@/utils/CodeDraftManager';
import { decodeToken, UserRole } from '@/lib/authToken';
import { queryClient } from '@/lib/queryClient';

export const MUST_CHANGE_PASSWORD_KEY = "mustChangePassword";
/** Fired when the API refuses a request because a password change is pending. */
export const PASSWORD_CHANGE_REQUIRED_EVENT = "password-change-required";

interface SignedInUser {
  id: number;
  email: string;
  role: UserRole;
  name: string;
  mustChangePassword: boolean;
}

/** Signs in and keeps the login token. Throws with the server's reason if refused. */
export const loginUser = async (credentials: { email: string; password: string }): Promise<SignedInUser> => {
  const { token, user } = await api.post<{ token: string; user: SignedInUser }>('/auth/login', credentials);
  localStorage.setItem("token", token);
  // Nothing loaded for whoever was signed in before.
  queryClient.clear();
  // The gate also opens on a 403 from the API, so this is only for the first
  // page after signing in.
  if (user.mustChangePassword) localStorage.setItem(MUST_CHANGE_PASSWORD_KEY, "1");
  else localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
  return user;
};

export const logout = (): void => {
  localStorage.removeItem("token");
  localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
  // Shared lab machines: leave nothing of this student for the next one.
  clearAllCodeDrafts();
  queryClient.clear();
};

export const getCurrentUser = () => {
  const user = decodeToken(localStorage.getItem("token"));
  return { user, isAuthenticated: user !== null };
};

export const isAuthenticated = (): boolean => {
  return getCurrentUser().isAuthenticated;
};

/**
 * Replaces the signed-in user's own password, or throws. On success the server returns a
 * token minted without the forced-change claim; swapping it in is what
 * actually lifts the API-level block, so the caller must not skip it.
 */
export const changeOwnPassword = async (currentPassword: string, newPassword: string): Promise<void> => {
  const { token } = await api.post<{ token: string }>("/auth/change-password", { currentPassword, newPassword });
  localStorage.setItem("token", token);
  localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
  // A page behind the password dialog was refused its data until now.
  void queryClient.invalidateQueries();
};
