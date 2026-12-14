import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarClock,
  ClipboardList,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { PageHeader } from '../../components/common/PageHeader';
import { ChartCard } from '../../components/dashboard/ChartCard';
import { Button } from '../../components/ui/Button';
import { PriorityBadge } from '../../components/ui/PriorityBadge';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getMyProfile } from '../../services/profileService';
import { getMyTasks } from '../../services/tasksService';

const STATUS_CHART_COLORS = {
  Pending: '#CA8A04',
  'In Progress': '#244A32',
  Completed: '#7AB332',
  Overdue: '#B91C1C',
};

function formatLabel(value, fallback = '—') {
  if (!value) return fallback;
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatDate(value) {
  if (!value) return 'No deadline';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Employee My Workload page powered by real FastAPI /api/tasks and /api/profile endpoints.
 */
export function MyWorkload() {
  const [taskItems, setTaskItems] = useState([]);
  const [employeeProfile, setEmployeeProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const loadWorkload = useCallback(async (signal, epoch) => {
    const [tasksRes, profileRes] = await Promise.all([
      getMyTasks({ signal }),
      getMyProfile(signal),
    ]);

    if (signal?.aborted || epoch !== requestEpochRef.current) return;

    setTaskItems(Array.isArray(tasksRes?.tasks) ? tasksRes.tasks : []);
    setEmployeeProfile(profileRes?.employee ?? null);
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await loadWorkload(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load your workload.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [loadWorkload]);

  const handleRefresh = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await loadWorkload(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load your workload.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [loadWorkload]);

  const workload = useMemo(() => {
    const nonCancelled = taskItems.filter(
      (entry) =>
        String(entry?.allocation?.allocation_status || '').toLowerCase() !== 'cancelled'
    );

    const normalized = nonCancelled.map((entry) => {
      const task = entry?.task || {};
      const allocation = entry?.allocation || {};
      const progress = entry?.progress || null;
      const allocStatus = String(allocation.allocation_status || 'active').toLowerCase();
      const taskStatus = String(task.task_status || 'pending').toLowerCase();
      const rawProgressStatus = progress?.status
        ? String(progress.status).toLowerCase()
        : 'pending';

      const isCompleted =
        allocStatus === 'completed' ||
        rawProgressStatus === 'completed' ||
        taskStatus === 'completed';

      const effectiveProgressStatus = isCompleted ? 'completed' : rawProgressStatus;
      const progressPct =
        progress?.progress_percentage !== null && progress?.progress_percentage !== undefined
          ? Number(progress.progress_percentage)
          : isCompleted
            ? 100
            : 0;

      return {
        allocationId: allocation.allocation_id,
        taskId: task.task_id,
        taskTitle: task.task_title || 'Untitled Task',
        priority: String(task.priority || 'medium').toLowerCase(),
        estimatedHours: Number(task.estimated_hours || 0),
        deadline: task.deadline,
        allocStatus,
        effectiveProgressStatus,
        progressPct,
      };
    });

    const activeTasks = normalized.filter((item) => item.allocStatus === 'active');
    const pendingCount = activeTasks.filter(
      (item) => item.effectiveProgressStatus === 'pending'
    ).length;
    const inProgressCount = activeTasks.filter(
      (item) => item.effectiveProgressStatus === 'in_progress'
    ).length;
    const overdueCount = activeTasks.filter(
      (item) => item.effectiveProgressStatus === 'overdue'
    ).length;
    const completedCount = normalized.filter(
      (item) => item.effectiveProgressStatus === 'completed'
    ).length;

    const overallCompletionPct =
      normalized.length > 0
        ? Math.round(
            normalized.reduce((sum, item) => sum + item.progressPct, 0) / normalized.length
          )
        : 0;

    const activeEstimatedHours = activeTasks.reduce(
      (sum, item) => sum + item.estimatedHours,
      0
    );
    const completedEstimatedHours = normalized
      .filter((item) => item.effectiveProgressStatus === 'completed')
      .reduce((sum, item) => sum + item.estimatedHours, 0);

    const weeklyCapacityHours = Number(employeeProfile?.weekly_capacity_hours || 0);
    const remainingCapacityHours =
      weeklyCapacityHours > 0 ? Math.max(0, weeklyCapacityHours - activeEstimatedHours) : 0;
    const utilizationPct =
      weeklyCapacityHours > 0
        ? Math.round((activeEstimatedHours / weeklyCapacityHours) * 100)
        : 0;

    const statusBreakdown = [
      { name: 'Pending', count: pendingCount, color: STATUS_CHART_COLORS.Pending },
      { name: 'In Progress', count: inProgressCount, color: STATUS_CHART_COLORS['In Progress'] },
      { name: 'Completed', count: completedCount, color: STATUS_CHART_COLORS.Completed },
      { name: 'Overdue', count: overdueCount, color: STATUS_CHART_COLORS.Overdue },
    ];

    const priorityCounts = { critical: 0, high: 0, medium: 0, low: 0 };
    activeTasks.forEach((item) => {
      if (item.priority in priorityCounts) {
        priorityCounts[item.priority] += 1;
      }
    });

    return {
      totalAssigned: normalized.length,
      activeTasks,
      activeCount: activeTasks.length,
      pendingCount,
      inProgressCount,
      completedCount,
      overdueCount,
      overallCompletionPct,
      activeEstimatedHours,
      completedEstimatedHours,
      weeklyCapacityHours,
      remainingCapacityHours,
      utilizationPct,
      statusBreakdown,
      priorityCounts,
    };
  }, [taskItems, employeeProfile]);

  const availabilityStatus = employeeProfile?.availability_status || 'unknown';
  const nonZeroStatusSegments = workload.statusBreakdown.filter((s) => s.count > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Workload"
        subtitle="Monitor your assigned task hours, execution progress, and weekly capacity balance."
        badge={
          !loading && !error ? (
            <StatusBadge status={formatLabel(availabilityStatus)} />
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRefresh}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            <Link
              to="/employee/tasks"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--color-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--color-primary-hover)]"
            >
              <span>Open My Tasks</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        }
      />

      {loading ? (
        <LoadingState label="Loading your workload and task progress..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Could not load workload"
          message={error}
          onRetry={handleRefresh}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <ChartCard
              title="Task Status Distribution"
              subtitle="Breakdown across pending, in-progress, completed, and overdue work"
              className="lg:col-span-6"
            >
              {workload.totalAssigned === 0 ? (
                <EmptyState
                  icon={Activity}
                  title="No assigned tasks yet"
                  description="Once your manager allocates tasks to you, your status breakdown will appear here."
                />
              ) : (
                <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-around">
                  <div className="relative h-48 w-48 shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={nonZeroStatusSegments}
                          dataKey="count"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={80}
                          paddingAngle={2}
                          strokeWidth={0}
                        >
                          {nonZeroStatusSegments.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val) => [`${val} task(s)`, 'Count']}
                          contentStyle={{
                            backgroundColor: '#FFFFFF',
                            borderRadius: '12px',
                            border: '1px solid #E5E9E0',
                            fontSize: '12px',
                            color: '#20231F',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-2xl font-bold text-[var(--color-text)]">
                        {workload.overallCompletionPct}%
                      </span>
                      <span className="text-[11px] font-semibold text-[var(--color-muted)]">
                        Avg. Progress
                      </span>
                    </div>
                  </div>

                  <div className="w-full max-w-xs space-y-2">
                    {workload.statusBreakdown.map((item) => (
                      <div
                        key={item.name}
                        className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 py-2"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: item.color }}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-[var(--color-text)]">
                            {item.name}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-[var(--color-text)]">
                          {item.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </ChartCard>

            <ChartCard
              title="Capacity & Priority Load"
              subtitle="Task-estimated hours vs. weekly baseline capacity"
              className="lg:col-span-6"
            >
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--color-text-secondary)]">
                      Active Task Estimated Hours vs. Weekly Baseline
                    </span>
                    <span className="font-bold text-[var(--color-text)]">
                      {workload.activeEstimatedHours}h /{' '}
                      {workload.weeklyCapacityHours > 0
                        ? `${workload.weeklyCapacityHours}h (${workload.utilizationPct}%)`
                        : '—'}
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className={`h-full rounded-full transition-all ${
                        workload.utilizationPct >= 90
                          ? 'bg-[var(--status-error-text)]'
                          : 'bg-[var(--color-primary)]'
                      }`}
                      style={{ width: `${Math.min(100, workload.utilizationPct)}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                      Completed Hours
                    </p>
                    <p className="mt-1 text-lg font-bold text-[var(--color-text)]">
                      {workload.completedEstimatedHours}h
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                      Remaining Capacity
                    </p>
                    <p className="mt-1 text-lg font-bold text-[var(--color-primary)]">
                      {workload.weeklyCapacityHours > 0
                        ? `${workload.remainingCapacityHours}h`
                        : '—'}
                    </p>
                  </div>
                </div>

                <div className="border-t border-[var(--color-border)] pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                    Active Tasks by Priority
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(workload.priorityCounts).map(([prio, count]) => (
                      <div
                        key={prio}
                        className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 py-1 text-xs"
                      >
                        <PriorityBadge priority={formatLabel(prio)} />
                        <span className="font-bold text-[var(--color-text)]">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </ChartCard>
          </div>

          <section className="rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[var(--color-text)]">
                  Active Workload Queue ({workload.activeCount})
                </h2>
                <p className="text-xs text-[var(--color-muted)]">
                  Current active allocations contributing to your workload
                </p>
              </div>
              <Link
                to="/employee/tasks"
                className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                Update Progress
              </Link>
            </div>

            {workload.activeTasks.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No active tasks in your queue"
                description="You currently have no active task allocations."
              />
            ) : (
              <div className="divide-y divide-[var(--color-border)]">
                {workload.activeTasks.map((item) => (
                  <div
                    key={item.allocationId}
                    className="flex flex-col gap-3 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--color-text)]">
                          {item.taskTitle}
                        </span>
                        <PriorityBadge priority={formatLabel(item.priority)} />
                        <StatusBadge status={formatLabel(item.effectiveProgressStatus)} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          {item.estimatedHours > 0 ? `${item.estimatedHours}h est.` : 'No est. hours'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5" />
                          Due: {formatDate(item.deadline)}
                        </span>
                      </div>
                    </div>

                    <div className="w-full sm:w-44">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--color-muted)]">Progress</span>
                        <span className="font-bold text-[var(--color-text)]">
                          {item.progressPct}%
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-border)]">
                        <div
                          className={`h-full rounded-full ${
                            item.effectiveProgressStatus === 'overdue'
                              ? 'bg-[var(--status-error-text)]'
                              : 'bg-[var(--color-primary)]'
                          }`}
                          style={{ width: `${Math.max(0, Math.min(100, item.progressPct))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
