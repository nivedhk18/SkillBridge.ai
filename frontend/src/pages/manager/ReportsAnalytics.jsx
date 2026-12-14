import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  RefreshCw,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { getManagerAnalyticsOverview } from '../../services/managerAnalyticsService';

const DATE_PRESETS = [
  { id: '7d', label: 'Last 7 days', days: 7 },
  { id: '30d', label: 'Last 30 days', days: 30 },
  { id: '3m', label: 'Last 3 months', days: 90 },
  { id: '6m', label: 'Last 6 months', days: 180 },
  { id: 'custom', label: 'Custom', days: null },
];

const STATUS_COLORS = {
  completed: '#1E5631',
  in_progress: '#244A32',
  pending: '#CA8A04',
  overdue: '#B91C1C',
};

function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function getPresetDates(days) {
  const end = new Date();
  const start = new Date(end);
  start.setDate(end.getDate() - (days - 1));
  return {
    startDate: toIsoDate(start),
    endDate: toIsoDate(end),
  };
}

function getInitials(name) {
  const parts = String(name || 'TM').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0] || 'TM').slice(0, 2).toUpperCase();
}

/**
 * Clean, user-friendly Manager Reports & Analytics dashboard.
 */
export function ReportsAnalytics() {
  const initialRange = useMemo(() => getPresetDates(30), []);

  const [preset, setPreset] = useState('30d');
  const [startDate, setStartDate] = useState(initialRange.startDate);
  const [endDate, setEndDate] = useState(initialRange.endDate);
  const [dateError, setDateError] = useState('');

  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const fetchAnalytics = useCallback(async (rangeStart, rangeEnd, signal, epoch) => {
    const data = await getManagerAnalyticsOverview({
      startDate: rangeStart,
      endDate: rangeEnd,
      signal,
    });
    if (signal?.aborted || epoch !== requestEpochRef.current) return;
    setAnalytics(data || null);
    setError('');
  }, []);

  useEffect(() => {
    if (!startDate || !endDate || startDate > endDate) return;

    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await fetchAnalytics(startDate, endDate, controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load analytics.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [startDate, endDate, fetchAnalytics]);

  const triggerReload = useCallback(
    (nextStart, nextEnd) => {
      if (!nextStart || !nextEnd) {
        setDateError('Please select both a start date and an end date.');
        return;
      }
      if (nextStart > nextEnd) {
        setDateError('Start date cannot be after end date.');
        return;
      }
      setDateError('');
      requestRef.current?.abort();
      const controller = new AbortController();
      requestRef.current = controller;
      const epoch = ++requestEpochRef.current;

      setLoading(true);
      setError('');

      (async () => {
        try {
          await fetchAnalytics(nextStart, nextEnd, controller.signal, epoch);
        } catch (err) {
          if (
            err?.name === 'AbortError' ||
            controller.signal.aborted ||
            epoch !== requestEpochRef.current
          ) {
            return;
          }
          setError(err?.message || 'Unable to load analytics.');
        } finally {
          if (!controller.signal.aborted && epoch === requestEpochRef.current) {
            setLoading(false);
          }
        }
      })();
    },
    [fetchAnalytics]
  );

  const handlePresetSelect = (presetId) => {
    setPreset(presetId);
    const match = DATE_PRESETS.find((p) => p.id === presetId);
    if (match && match.days) {
      const { startDate: s, endDate: e } = getPresetDates(match.days);
      setStartDate(s);
      setEndDate(e);
      triggerReload(s, e);
    }
  };

  const handleCustomDateChange = (nextStart, nextEnd) => {
    setPreset('custom');
    setStartDate(nextStart);
    setEndDate(nextEnd);
    if (nextStart && nextEnd && nextStart <= nextEnd) {
      triggerReload(nextStart, nextEnd);
    } else if (nextStart && nextEnd && nextStart > nextEnd) {
      setDateError('Start date cannot be after end date.');
    }
  };

  const summary = analytics?.summary;
  const statusDistribution = useMemo(
    () => analytics?.status_distribution || [],
    [analytics]
  );
  const employeeWorkload = useMemo(
    () => analytics?.employee_workload || [],
    [analytics]
  );
  const trends = useMemo(() => analytics?.trends || [], [analytics]);
  const metadata = analytics?.metadata;

  return (
    <div className="min-w-0 space-y-8">
      {/* Header & Timeframe Controls */}
      <header className="space-y-5 border-b border-[var(--color-border)] pb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">
              Reports &amp; Analytics
            </h1>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              Understand how your team is progressing, spot overdue work early, and balance task assignments.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => triggerReload(startDate, endDate)}
            disabled={loading}
            className="self-start"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Timeframe filter"
          >
            {DATE_PRESETS.map((item) => {
              const active = preset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePresetSelect(item.id)}
                  className={`h-8 rounded-full px-3.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[var(--color-primary)] text-white'
                      : 'border border-[var(--color-border)] bg-[var(--bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="analytics-start-date" className="text-[var(--color-muted)]">
              From
            </label>
            <input
              id="analytics-start-date"
              type="date"
              value={startDate}
              onChange={(e) => handleCustomDateChange(e.target.value, endDate)}
              className="h-8 rounded-lg border border-[var(--color-border)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
            />
            <label htmlFor="analytics-end-date" className="text-[var(--color-muted)]">
              To
            </label>
            <input
              id="analytics-end-date"
              type="date"
              value={endDate}
              onChange={(e) => handleCustomDateChange(startDate, e.target.value)}
              className="h-8 rounded-lg border border-[var(--color-border)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
            />
          </div>
        </div>

        {dateError && (
          <p role="alert" className="text-xs font-medium text-[var(--status-error-text)]">
            {dateError}
          </p>
        )}
      </header>

      {loading ? (
        <LoadingState label="Preparing team reports and analytics..." rows={5} />
      ) : error ? (
        <ErrorState
          title="Unable to load analytics"
          message={error}
          onRetry={() => triggerReload(startDate, endDate)}
        />
      ) : !summary || summary.total_employees === 0 ? (
        <EmptyState
          icon={Users}
          title="No team members yet"
          description="Reports and workload comparisons will appear once employees are assigned to your team."
        />
      ) : (
        <div className="space-y-8">
          {/* Plain-English Quick Takeaway */}
          {summary.assigned_tasks > 0 && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
                summary.overdue_tasks > 0
                  ? 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                  : 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
              }`}
            >
              <div className="flex items-center gap-2.5 font-medium">
                {summary.overdue_tasks > 0 ? (
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {summary.assigned_tasks} {summary.assigned_tasks === 1 ? 'task' : 'tasks'} assigned
                  in this period &middot; {summary.completion_rate}% completed
                  {summary.overdue_tasks > 0
                    ? ` · ${summary.overdue_tasks} overdue ${
                        summary.overdue_tasks === 1 ? 'task needs' : 'tasks need'
                      } attention`
                    : ' · On track with 0 overdue tasks'}
                </span>
              </div>
              {summary.overdue_tasks > 0 && (
                <Link
                  to="/manager/tasks"
                  className="inline-flex items-center gap-1 text-xs font-semibold underline hover:opacity-80"
                >
                  <span>Review in Task Management</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          )}

          {/* Section 2: Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section
              aria-label="Task status breakdown"
              className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 lg:col-span-5"
            >
              <div className="mb-4">
                <h2 className="text-base font-bold text-[var(--color-text)]">
                  Where Tasks Stand
                </h2>
                <p className="text-xs text-[var(--color-muted)]">
                  Current status of tasks assigned in this timeframe
                </p>
              </div>

              {summary.assigned_tasks === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="No tasks in this timeframe"
                  description="Try selecting a wider date range above."
                />
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={statusDistribution}
                      margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E9E0" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 12, fill: '#575E55' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: '#575E55' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(val) => [`${val} task(s)`, 'Count']}
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderRadius: '10px',
                          border: '1px solid #E5E9E0',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="count" name="Tasks" radius={[6, 6, 0, 0]} maxBarSize={42}>
                        {statusDistribution.map((entry) => (
                          <Cell
                            key={entry.status}
                            fill={STATUS_COLORS[entry.status] || '#244A32'}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section
              aria-label="Delivery trends over time"
              className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 lg:col-span-7"
            >
              <div className="mb-4">
                <h2 className="text-base font-bold text-[var(--color-text)]">
                  Delivery Over Time ({metadata?.trend_granularity === 'month' ? 'Monthly' : 'Weekly'})
                </h2>
                <p className="text-xs text-[var(--color-muted)]">
                  Compares how many tasks were assigned vs. completed over time
                </p>
              </div>

              {trends.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="No trend data yet"
                  description="Trends appear once tasks are assigned during this period."
                />
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={trends}
                      margin={{ top: 8, right: 16, left: -18, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E9E0" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 12, fill: '#575E55' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: '#575E55' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#FFFFFF',
                          borderRadius: '10px',
                          border: '1px solid #E5E9E0',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line
                        type="monotone"
                        dataKey="assigned_count"
                        name="Assigned"
                        stroke="#244A32"
                        strokeWidth={2.5}
                        dot={{ r: 3.5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="completed_count"
                        name="Completed"
                        stroke="#7AB332"
                        strokeWidth={2.5}
                        dot={{ r: 3.5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {/* Section 3: Team Workload Table */}
          <section
            aria-label="Employee workload comparison"
            className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)]"
          >
            <div className="flex flex-col gap-2 border-b border-[var(--color-border)] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-[var(--color-text)]">
                  Team Workload Comparison
                </h2>
                <p className="text-xs text-[var(--color-muted)]">
                  Task counts and completion rate per employee
                </p>
              </div>
              {metadata?.highest_workload_employee && (
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[var(--color-text-secondary)]">
                    Most assigned:{' '}
                    <strong className="font-semibold text-[var(--color-text)]">
                      {metadata.highest_workload_employee}
                    </strong>
                  </span>
                  <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-[var(--color-text-secondary)]">
                    Least assigned:{' '}
                    <strong className="font-semibold text-[var(--color-text)]">
                      {metadata.lowest_workload_employee}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[46rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--color-border)] bg-[var(--bg-subtle)]/50 text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
                    <th className="px-6 py-3">Employee</th>
                    <th className="px-3 py-3 text-right">Assigned</th>
                    <th className="px-3 py-3 text-right">Active Now</th>
                    <th className="px-3 py-3 text-right">Completed</th>
                    <th className="px-3 py-3 text-right">In Progress</th>
                    <th className="px-3 py-3 text-right">Pending</th>
                    <th className="px-3 py-3 text-right">Overdue</th>
                    <th className="px-6 py-3 text-right">Avg. Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {employeeWorkload.map((emp) => (
                    <tr
                      key={emp.employee_id}
                      className="transition-colors hover:bg-[var(--bg-subtle)]/30"
                    >
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-3">
                          <Avatar
                            initials={getInitials(emp.employee_name)}
                            alt={emp.employee_name}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <Link
                              to={`/manager/employees/${encodeURIComponent(emp.employee_id)}`}
                              className="font-semibold text-[var(--color-text)] hover:text-[var(--color-primary)]"
                            >
                              {emp.employee_name}
                            </Link>
                            <p className="text-xs text-[var(--color-muted)]">
                              {emp.job_role || 'Employee'}
                              {emp.department ? ` · ${emp.department}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-right font-semibold tabular-nums text-[var(--color-text)]">
                        {emp.assigned_tasks}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums text-[var(--color-text-secondary)]">
                        {emp.active_allocations}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums text-[#1E5631]">
                        {emp.completed_tasks}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums text-[var(--color-primary)]">
                        {emp.in_progress_tasks}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums text-[var(--color-text-secondary)]">
                        {emp.pending_tasks}
                      </td>
                      <td className="px-3 py-3.5 text-right tabular-nums">
                        {emp.overdue_tasks > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-error-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--status-error-text)]">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            {emp.overdue_tasks}
                          </span>
                        ) : (
                          <span className="text-[var(--color-muted)]">0</span>
                        )}
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="ml-auto flex w-28 items-center justify-end gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--color-border)]">
                            <div
                              className="h-full rounded-full bg-[var(--color-primary)]"
                              style={{ width: `${emp.average_progress ?? emp.completion_rate}%` }}
                            />
                          </div>
                          <span className="w-11 text-right text-xs font-semibold tabular-nums text-[var(--color-text)]">
                            {emp.average_progress ?? emp.completion_rate}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p className="text-xs text-[var(--color-muted)]">
            Note: Assigned counts reflect tasks allocated between {metadata?.start_date} and{' '}
            {metadata?.end_date}. Overdue counts show the current status of those tasks, and workload comparisons are based on task counts.
          </p>
        </div>
      )}
    </div>
  );
}
