import { ArrowLeft, Clock, Layers } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from './PageHeader';

/**
 * Clean placeholder layout for modules scheduled in upcoming development phases.
 */
export function PagePlaceholder({
  title,
  description,
  icon: Icon = Layers,
  plannedFeatures = [],
  dashboardPath = '/',
  moduleCategory,
}) {
  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        subtitle={description}
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-info-border)] bg-[var(--color-accent-soft)] px-3 py-0.5 text-xs font-semibold text-[var(--color-primary)]">
            <Clock className="h-3 w-3" aria-hidden="true" />
            Foundation Phase
          </span>
        }
        actions={
          <Link
            to={dashboardPath}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--color-text)] transition-colors duration-150 hover:bg-[var(--bg-subtle)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[var(--color-muted)]" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="flex flex-col justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] lg:col-span-5">
          <div>
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent)] text-[var(--color-primary)]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                {moduleCategory && (
                  <p className="text-xs font-semibold tracking-wider text-[var(--color-primary)] uppercase">
                    {moduleCategory}
                  </p>
                )}
                <h2 className="text-lg font-bold tracking-tight text-[var(--color-text)]">
                  {title} Module
                </h2>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--color-text-secondary)]">
              This module is connected to SkillBridge.ai role-based navigation and route
              access control. Interactive workflows, API integrations, and domain business
              rules will be connected in subsequent phases.
            </p>
          </div>

          <div className="mt-6 rounded-xl border border-dashed border-[var(--color-border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-xs text-[var(--color-text-secondary)]">
            Protected by role-based routing &middot; Ready for API integration
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] lg:col-span-7">
          <h3 className="text-xs font-semibold tracking-wider text-[var(--color-muted)] uppercase">
            Planned Functional Scope
          </h3>
          {plannedFeatures.length > 0 ? (
            <ul className="mt-4 divide-y divide-[var(--color-border)]">
              {plannedFeatures.map((item, idx) => (
                <li
                  key={item}
                  className="flex items-start gap-3.5 py-3.5 text-sm text-[var(--color-text)] first:pt-0 last:pb-0"
                >
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-soft)] text-xs font-bold text-[var(--color-primary)]">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-[var(--color-muted)]">
              Module capabilities will be added in upcoming phases.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
