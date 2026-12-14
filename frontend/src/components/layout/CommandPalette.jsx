import { useEffect, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

/**
 * Quick-navigation command modal triggered via search bar or Ctrl/Cmd+K.
 */
export function CommandPalette({ open, onClose, items = [] }) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filteredItems = items.filter(
    (item) =>
      item.label.toLowerCase().includes(q) || item.path.toLowerCase().includes(q)
  );

  const handleGo = (path) => {
    setQuery('');
    onClose?.();
    navigate(path);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#20231F]/35 px-4 pt-16 sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Quick module search"
      onClick={onClose}
    >
      <div
        className="animate-fade-subtle w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--color-border)] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--color-muted)]" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search modules..."
            aria-label="Search modules"
            className="w-full bg-transparent text-sm text-[var(--color-text)] placeholder:text-[var(--color-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search modal"
            className="rounded-lg p-1 text-[var(--color-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 space-y-4 overflow-y-auto p-3 scrollbar-thin">
          <div>
            <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
              Workspace Modules
            </p>
            {filteredItems.length === 0 ? (
              <p className="px-2 py-3 text-xs text-[var(--color-muted)]">
                No matching modules found.
              </p>
            ) : (
              <ul className="space-y-0.5">
                {filteredItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.path}>
                      <button
                        type="button"
                        onClick={() => handleGo(item.path)}
                        className="group flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-medium text-[var(--color-text)] transition-colors duration-150 hover:bg-[var(--bg-subtle)]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-4 w-4 text-[var(--color-muted)] group-hover:text-[var(--color-primary)]" aria-hidden="true" />
                          <span>{item.label}</span>
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-[var(--color-muted)] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--color-border)] bg-[var(--bg-canvas)] px-4 py-2 text-[11px] text-[var(--color-muted)]">
          <span>Keyboard shortcut: Ctrl / Cmd + K</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
