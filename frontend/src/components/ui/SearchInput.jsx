import { Search, X } from 'lucide-react';

/**
 * Minimal search input with rounded corners and soft green focus ring.
 */
export function SearchInput({
  value = '',
  onChange,
  placeholder = 'Search...',
  ariaLabel = 'Search',
  className = '',
  inputClassName = '',
}) {
  return (
    <div className={`relative flex items-center ${className}`}>
      <Search
        className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--color-muted)]"
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={`h-9 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] pr-8 pl-9.5 text-sm text-[var(--color-text)] placeholder:text-[var(--color-muted)] transition-colors duration-150 focus:border-[var(--color-primary)] focus:outline-2 focus:outline-[var(--color-accent)]/60 ${inputClassName}`}
      />
      {value && onChange && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2 rounded-lg p-1 text-[var(--color-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
