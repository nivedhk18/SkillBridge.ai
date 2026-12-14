import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Settings, UserCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROLE_DEFAULT_ROUTES, ROLES } from '../../data/navigation';
import { Avatar } from '../ui/Avatar';

/**
 * Topbar user profile menu with identity details and sign out.
 */
export function UserProfileMenu({ user, role, onLogout }) {
  const [open, setOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const menuRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  if (!user) return null;

  const settingsRoute =
    role === ROLES.ADMIN
      ? '/admin/settings'
      : role === ROLES.EMPLOYEE
      ? '/employee/settings'
      : '/manager/settings';

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    setOpen(false);
    try {
      await onLogout?.();
    } finally {
      setIsSigningOut(false);
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] py-1 pr-3 pl-1.5 transition-colors duration-150 hover:bg-[var(--bg-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
      >
        <Avatar initials={user.initials} alt={user.name} size="sm" />
        <span className="hidden text-left sm:block">
          <span className="block text-xs font-semibold text-[var(--color-text)]">
            {user.name}
          </span>
          <span className="block text-[11px] text-[var(--color-muted)]">
            {user.roleTitle}
          </span>
        </span>
        <ChevronDown
          className="hidden h-3.5 w-3.5 text-[var(--color-muted)] sm:block"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className="animate-fade-subtle absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] py-1.5 shadow-[var(--shadow-popover)]"
        >
          <div className="border-b border-[var(--color-border)] px-4 py-3">
            <p className="text-sm font-bold text-[var(--color-text)]">{user.name}</p>
            <p className="truncate text-xs text-[var(--color-muted)]">{user.email}</p>
          </div>

          <div className="px-1.5 pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigate(ROLE_DEFAULT_ROUTES[role] || '/');
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm text-[var(--color-text)] hover:bg-[var(--bg-subtle)]"
            >
              <UserCheck className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />
              <span>Workspace Overview</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigate(settingsRoute);
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm text-[var(--color-text)] hover:bg-[var(--bg-subtle)]"
            >
              <Settings className="h-4 w-4 text-[var(--color-muted)]" aria-hidden="true" />
              <span>Settings</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={handleSignOut}
              className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-medium text-[var(--status-error-text)] hover:bg-[var(--status-error-bg)]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
