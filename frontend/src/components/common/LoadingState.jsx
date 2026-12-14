/**
 * Standardized loading skeleton for rounded cards and tables.
 */
export function LoadingState({ label = 'Loading data...', rows = 3, className = '' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] ${className}`}
    >
      <div className="flex items-center gap-2.5">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--color-primary)] border-t-transparent" />
        <span className="text-xs font-medium text-[var(--color-text-secondary)]">{label}</span>
      </div>
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="h-3.5 animate-pulse rounded-lg bg-[var(--bg-subtle)]"
            style={{ width: `${94 - i * 14}%` }}
          />
        ))}
      </div>
    </div>
  );
}
