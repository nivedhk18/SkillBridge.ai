import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { SidebarItem } from './SidebarItem';

/**
 * Clean collapsible side navigation for desktop and drawer for mobile/tablet.
 */
export function Sidebar({
  items = [],
  user,
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
}) {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onCloseMobile?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const renderSidebarBody = (isCollapsed, isMobile = false) => (
    <div className="flex h-full flex-col border-r border-[var(--color-border)] bg-[var(--bg-surface)]">
      <div
        className={`flex h-12 shrink-0 items-center border-b border-[var(--color-border)] px-3.5 ${
          isCollapsed ? 'justify-center' : 'justify-between'
        }`}
      >
        {!isCollapsed && (
          <span className="px-1 text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
            Workspace Menu
          </span>
        )}
        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1 text-[var(--color-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand navigation' : 'Collapse navigation'}
            title={isCollapsed ? 'Expand navigation' : 'Collapse navigation'}
            className="hidden rounded-lg p-1 text-[var(--color-muted)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)] lg:inline-flex"
          >
            {isCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      <nav
        aria-label="Workspace modules"
        className="scrollbar-thin flex-1 space-y-1 overflow-y-auto px-3 py-4"
      >
        {items.map((item) => (
          <SidebarItem
            key={item.path}
            item={item}
            collapsed={isCollapsed}
            onNavigate={isMobile ? onCloseMobile : undefined}
          />
        ))}
      </nav>

      {user && (
        <div className="shrink-0 border-t border-[var(--color-border)] p-3">
          <div
            className={`flex items-center gap-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-2.5 py-2 ${
              isCollapsed ? 'justify-center px-1' : ''
            }`}
            title={isCollapsed ? `${user.name} (${user.roleTitle})` : undefined}
          >
            <Avatar initials={user.initials} alt={user.name} size="sm" />
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[var(--color-text)]">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-[var(--color-muted)]">
                  {user.roleTitle}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`hidden shrink-0 transition-all duration-150 lg:block ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-16 h-[calc(100vh-4rem)]">
          {renderSidebarBody(collapsed, false)}
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-[#20231F]/35"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-68 max-w-[82vw] shadow-lg">
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
