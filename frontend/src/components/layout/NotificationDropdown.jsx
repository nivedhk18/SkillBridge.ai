import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';

/**
 * Notification bell dropdown (shows empty state when no live notifications exist).
 */
export function NotificationDropdown() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Notifications"
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] text-[var(--color-text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
      </button>

      {open && (
        <div className="animate-fade-subtle absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]">
          <div className="flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--bg-canvas)] px-4 py-3">
            <h3 className="text-xs font-bold tracking-wide text-[var(--color-text)] uppercase">
              Notifications
            </h3>
          </div>

          <div className="px-4 py-6 text-center text-xs text-[var(--color-muted)]">
            No new notifications.
          </div>
        </div>
      )}
    </div>
  );
}
