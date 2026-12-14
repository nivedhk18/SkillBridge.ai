/**
 * Asymmetrical hero banner inspired by the reference design's soft lime accent
 * block and crisp white container hierarchy.
 */
export function WelcomeBanner({ title, subtitle, badgeText, primaryAction }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-card)]">
      <div className="flex flex-col justify-between gap-4 rounded-2xl bg-[var(--color-accent)]/35 px-6 py-6 sm:flex-row sm:items-center sm:px-7">
        <div className="min-w-0">
          {badgeText && (
            <span className="mb-2.5 inline-flex items-center rounded-full bg-[var(--bg-surface)] px-3 py-1 text-[11px] font-bold tracking-wider text-[var(--color-primary)] uppercase ring-1 ring-[var(--color-border)]">
              {badgeText}
            </span>
          )}
          <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">
            {title}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--color-text-secondary)]">
            {subtitle}
          </p>
        </div>

        {primaryAction && <div className="shrink-0">{primaryAction}</div>}
      </div>
    </section>
  );
}
