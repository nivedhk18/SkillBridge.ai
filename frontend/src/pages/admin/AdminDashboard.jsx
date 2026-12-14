import { ArrowRight, Sliders } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChartCard } from '../../components/dashboard/ChartCard';
import { WelcomeBanner } from '../../components/dashboard/WelcomeBanner';
import { useAuth } from '../../hooks/useAuth';

const WEIGHT_COLORS = ['#244A32', '#3F6F4E', '#7AB332'];

const DETERMINISTIC_WEIGHTS = [
  { id: 'skill-match', label: 'Skill Match', weight: 65 },
  { id: 'availability', label: 'Availability', weight: 20 },
  { id: 'workload', label: 'Workload Balance', weight: 15 },
];

/**
 * Administrator Dashboard displaying authoritative deterministic AI scoring weights
 * and workspace navigation without mock metrics.
 */
export function AdminDashboard() {
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <WelcomeBanner
        title={`Welcome back, ${user?.firstName || user?.name || 'Administrator'}`}
        subtitle="Platform governance and deterministic AI matching weight configuration."
        badgeText="System Administration"
        primaryAction={
          <Link
            to="/admin/ai-configuration"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--color-primary-hover)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2"
          >
            <Sliders className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
            <span>Configure AI Engine</span>
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <ChartCard
          title="AI Task Allocation Weights"
          subtitle="Active deterministic scoring distribution"
          className="lg:col-span-6"
          action={
            <Link
              to="/admin/ai-configuration"
              className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-accent-soft)]"
            >
              <span>Adjust Weights</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          }
        >
          <div className="space-y-4 py-1">
            {DETERMINISTIC_WEIGHTS.map((item, idx) => (
              <div key={item.id} className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-[var(--color-text)]">
                    {item.label}
                  </span>
                  <span className="rounded-full border border-[var(--color-border)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-text)]">
                    {item.weight}%
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${item.weight}%`,
                      backgroundColor: WEIGHT_COLORS[idx % WEIGHT_COLORS.length],
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </ChartCard>

        <ChartCard
          title="Organization Metrics"
          subtitle="Live organization-wide analytics"
          className="lg:col-span-6"
        >
          <p className="py-6 text-sm text-[var(--color-text-secondary)]">
            Admin-wide organization analytics endpoints are not connected yet. Use Manager and Employee workspaces for live task and skill operations.
          </p>
        </ChartCard>
      </div>
    </div>
  );
}
