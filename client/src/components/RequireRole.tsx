import React from "react";
import { Navigate, Outlet } from "react-router-dom";
import { getCurrentUser } from "@/services/AuthService";
import { dashboardPathForRole, UserRole } from "@/lib/authToken";

/** Shows its pages only to signed-in users with one of `roles` (any role when
 *  left out). The server checks every request itself; this keeps people off
 *  pages that could only fail for them. */
const RequireRole: React.FC<{ roles?: UserRole[]; children?: React.ReactNode }> = ({ roles, children }) => {
  const { user, isAuthenticated } = getCurrentUser();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (roles && !roles.some((role) => role === user?.role)) return <Navigate to={dashboardPathForRole(user?.role)} replace />;
  return <>{children ?? <Outlet />}</>;
};

export default RequireRole;
