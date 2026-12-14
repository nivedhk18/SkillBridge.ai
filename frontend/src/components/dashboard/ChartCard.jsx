/**
 * Rounded white card container for analytics charts, tables, and module summaries.
 */
export function ChartCard({
  title,
  subtitle,
  action,
  children,
  className = '',
  bodyClassName = '',
}) {
  return (
    <section
      className={`flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6 ${className}`}
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-4">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-[var(--color-text)] sm:text-lg">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">{subtitle}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className={`flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}
