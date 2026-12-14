import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Breadcrumbs } from '../components/common/Breadcrumbs';
import { Footer } from '../components/common/Footer';
import { CommandPalette } from '../components/layout/CommandPalette';
import { Sidebar } from '../components/layout/Sidebar';
import { Topbar } from '../components/layout/Topbar';
import { NAVIGATION_BY_ROLE } from '../data/navigation';
import { useAuth } from '../hooks/useAuth';

/**
 * Modern SaaS application shell with top navigation bar, clean collapsible
 * sidebar, generous rounded content container, breadcrumbs, and footer.
 */
export function DashboardLayout() {
  const { user, role, logout } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const location = useLocation();

  const navigationItems = NAVIGATION_BY_ROLE[role] || [];

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  return (
    <div className="flex min-h-screen w-full flex-col bg-[var(--bg-canvas)] text-[var(--color-text)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-[var(--color-primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <Topbar
        user={user}
        role={role}
        navItems={navigationItems}
        onLogout={logout}
        onOpenMobileNav={() => setMobileMenuOpen(true)}
        onOpenCommandPalette={() => setCommandOpen(true)}
      />

      <div className="flex flex-1">
        <Sidebar
          items={navigationItems}
          user={user}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <div
              key={location.pathname}
              className="animate-fade-subtle mx-auto w-full max-w-[1400px]"
            >
              <Breadcrumbs role={role} />
              <Outlet key={user?.id || 'anonymous'} />
            </div>
          </main>

          <Footer />
        </div>
      </div>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        items={navigationItems}
      />
    </div>
  );
}
