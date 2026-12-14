import { ArrowLeft, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Footer } from '../components/common/Footer';
import { ROLE_DEFAULT_ROUTES } from '../data/navigation';
import { useAuth } from '../hooks/useAuth';

/**
 * Clean 404 Not Found page aligned with the SkillBridge.ai green & neutral design system.
 */
export function NotFound() {
  const { isAuthenticated, role } = useAuth();
  const homePath = isAuthenticated ? ROLE_DEFAULT_ROUTES[role] : '/login';

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <main className="flex flex-1 flex-col items-center justify-center px-4 text-center">
        <div className="w-full max-w-md rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-card)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-accent-soft)] text-[var(--color-primary)]">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-4 text-xs font-bold tracking-wider text-[var(--color-primary)] uppercase">
            HTTP 404
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[var(--color-text)]">
            Page Not Found
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
            The requested URL does not exist or is not accessible from your current workspace role.
          </p>
          <Link
            to={homePath}
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--color-primary-hover)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{isAuthenticated ? 'Return to Dashboard' : 'Back to Login'}</span>
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
