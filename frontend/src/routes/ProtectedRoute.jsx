import { Navigate, Outlet } from 'react-router-dom';
import { LoadingState } from '../components/common/LoadingState';
import { ROLE_DEFAULT_ROUTES } from '../data/navigation';
import { useAuth } from '../hooks/useAuth';

/**
 * Route guard enforcing authentication and role-based access control.
 * Waits for session restoration, redirects unauthenticated visitors to /login,
 * and redirects cross-role access to the user's own workspace.
 */
export function ProtectedRoute({ allowedRoles }) {
  const { isAuthenticated, isLoading, role } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4">
        <div className="w-full max-w-sm">
          <LoadingState label="Verifying session..." rows={2} />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={ROLE_DEFAULT_ROUTES[role] || '/login'} replace />;
  }

  return <Outlet />;
}
