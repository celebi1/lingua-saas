import { Navigate, Outlet } from 'react-router-dom';
import type { Role } from '../api/types';
import { defaultRouteForRole, useAuthStore } from '../store/authStore';

export function ProtectedRoute({ allowedRoles }: { allowedRoles?: Role[] }) {
  const { accessToken, user } = useAuthStore();

  if (!accessToken || !user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={defaultRouteForRole(user.role)} replace />;
  }

  return <Outlet />;
}
