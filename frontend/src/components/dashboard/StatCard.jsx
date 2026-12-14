const TREND_STYLES = {
  positive: 'text-[var(--status-success-text)] bg-[var(--status-success-bg)]',
  warning: 'text-[var(--status-warning-text)] bg-[var(--status-warning-bg)]',
  danger: 'text-[var(--status-error-text)] bg-[var(--status-error-bg)]',
  neutral: 'text-[var(--color-text-secondary)] bg-[var(--bg-subtle)]',
};

/**
 * Rounded KPI statistic card with bold metric value and soft lime icon container.
 */
export function StatCard({
  label,
  value,
  subtitle,
  icon: Icon,
  trend = 'neutral',
  className = '',
}) {
  const trendClass = TREND_STYLES[trend] || TREND_STYLES.neutral;

  return (
    <div
      className={`rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] transition-colors duration-150 hover:border-[var(--color-border-strong)] sm:p-6 ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">
          {label}
        </p>
        {Icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)]">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-3xl font-bold tracking-tight text-[var(--color-text)]">
          {value}
        </p>
        {subtitle && (
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${trendClass}`}>
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
