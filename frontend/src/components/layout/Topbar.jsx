import { Menu, Search } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import {
  ROLE_DEFAULT_ROUTES,
  ROLE_SEARCH_PLACEHOLDERS,
} from '../../data/navigation';
import { BrandLogo } from '../common/BrandLogo';
import { NotificationDropdown } from './NotificationDropdown';
import { UserProfileMenu } from './UserProfileMenu';

/**
 * Refined SaaS top navigation bar with brand identity, quick module links,
 * search trigger, notifications, and user menu.
 */
export function Topbar({
  user,
  role,
  navItems = [],
  onLogout,
  onOpenMobileNav,
  onOpenCommandPalette,
}) {
  const primaryNavShortcuts = navItems.slice(0, 3);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-[var(--color-border)] bg-[var(--bg-surface)] px-4 sm:px-6">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <Link
          to={ROLE_DEFAULT_ROUTES[role] || '/'}
          className="focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
        >
          <BrandLogo />
        </Link>

        <nav
          aria-label="Quick navigation"
          className="hidden items-center gap-1 border-l border-[var(--color-border)] pl-4 xl:flex"
        >
          {primaryNavShortcuts.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  isActive
                    ? 'bg-[var(--color-accent-soft)] font-semibold text-[var(--color-primary)]'
                    : 'text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="flex flex-1 items-center justify-end gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="hidden h-9 w-full max-w-xs items-center justify-between rounded-full border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 text-xs text-[var(--color-muted)] transition-colors duration-150 hover:border-[var(--color-border-strong)] hover:text-[var(--color-text)] md:flex"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{ROLE_SEARCH_PLACEHOLDERS[role] || 'Search modules...'}</span>
          </span>
          <kbd className="rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-text-secondary)]">
            Ctrl K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Search modules"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] md:hidden"
        >
          <Search className="h-4 w-4" />
        </button>

        <NotificationDropdown role={role} />

        <UserProfileMenu user={user} role={role} onLogout={onLogout} />
      </div>
    </header>
  );
}
