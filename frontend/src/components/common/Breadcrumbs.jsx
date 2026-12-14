import { ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { NAVIGATION_BY_ROLE, ROLE_DEFAULT_ROUTES, ROLES } from '../../data/navigation';

const ROLE_WORKSPACE_NAMES = {
  [ROLES.MANAGER]: 'Manager',
  [ROLES.EMPLOYEE]: 'Employee',
  [ROLES.ADMIN]: 'Administrator',
};

/**
 * Accessible breadcrumb navigation derived from the current route and role.
 */
export function Breadcrumbs({ role }) {
  const location = useLocation();
  const items = NAVIGATION_BY_ROLE[role] || [];
  const currentItem = items.find(
    (item) =>
      item.path === location.pathname ||
      location.pathname.startsWith(`${item.path}/`),
  );
  const homePath = ROLE_DEFAULT_ROUTES[role] || '/';
  const workspaceLabel = ROLE_WORKSPACE_NAMES[role] || 'Workspace';
  const currentLabel = currentItem?.label || 'Overview';
  const isDashboard = location.pathname === homePath;

  return (
    <nav aria-label="Breadcrumb" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--color-muted)]">
        <li>
          <Link
            to={homePath}
            className="font-medium text-[var(--color-text-secondary)] transition-colors duration-150 hover:text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
          >
            SkillBridge.ai
          </Link>
        </li>
        <li aria-hidden="true">
          <ChevronRight className="h-3.5 w-3.5 text-[var(--color-muted)]" />
        </li>
        <li>
          <Link
            to={homePath}
            className="font-medium text-[var(--color-text-secondary)] transition-colors duration-150 hover:text-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
          >
            {workspaceLabel}
          </Link>
        </li>
        <li aria-hidden="true">
          <ChevronRight className="h-3.5 w-3.5 text-[var(--color-muted)]" />
        </li>
        <li aria-current="page" className="font-semibold text-[var(--color-text)]">
          {isDashboard ? 'Dashboard' : currentLabel}
        </li>
      </ol>
    </nav>
  );
}
