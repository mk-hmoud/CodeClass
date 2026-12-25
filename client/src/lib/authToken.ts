export type UserRole = "admin" | "instructor" | "student";

export interface TokenUser {
  id?: number;
  email?: string;
  role?: UserRole;
  first_name?: string;
  last_name?: string;
  name?: string;
  /** When the token was issued, in seconds: the last sign-in. */
  iat?: number;
}

/**
 * Reads the user out of a login token. A token is base64url and UTF-8, while
 * atob() only knows plain base64 and one byte per letter: used alone it garbles
 * names like "Ömer" and refuses some tokens completely.
 */
export const decodeToken = (token: string | null): TokenUser | null => {
  if (!token) return null;
  try {
    const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const user = JSON.parse(new TextDecoder().decode(bytes));
    return user && typeof user === "object" ? user : null;
  } catch {
    return null;
  }
};

export const dashboardPathForRole = (role: string | undefined): string => {
  if (role === "admin" || role === "instructor" || role === "student") return `/${role}/dashboard`;
  return "/login";
};
