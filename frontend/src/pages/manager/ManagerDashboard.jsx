import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ChartCard } from '../../components/dashboard/ChartCard';
import { StatCard } from '../../components/dashboard/StatCard';
import { WelcomeBanner } from '../../components/dashboard/WelcomeBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { ErrorState } from '../../components/common/ErrorState';
import { useAuth } from '../../hooks/useAuth';
import { getManagerEmployees } from '../../services/managerEmployeesService';
import { getManagerTasksOverview } from '../../services/managerTasksService';

const AVAILABILITY_COLORS = {
  Available: '#7AB332',
  Busy: '#CA8A04',
  Unavailable: '#B91C1C',
};

export function ManagerDashboard() {
  const { user } = useAuth();
  const [employees, setEmployees] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const fetchDashboardData = useCallback(async (signal, epoch) => {
    const [empData, taskData] = await Promise.all([
      getManagerEmployees(signal),
      getManagerTasksOverview(signal),
    ]);
    if (signal?.aborted || epoch !== requestEpochRef.current) return;
    setEmployees(Array.isArray(empData?.employees) ? empData.employees : []);
    setTasks(Array.isArray(taskData?.tasks) ? taskData.tasks : []);
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await fetchDashboardData(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load manager dashboard metrics.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [fetchDashboardData]);

  const handleRetry = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await fetchDashboardData(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load manager dashboard metrics.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [fetchDashboardData]);

  const stats = useMemo(() => {
    const activeTasks = tasks.filter((t) =>
      ['assigned', 'in_progress'].includes((t.task_status || '').toLowerCase()),
    ).length;
    const pendingTasks = tasks.filter(
      (t) => (t.task_status || '').toLowerCase() === 'pending',
    ).length;
    const completedTasks = tasks.filter(
      (t) => (t.task_status || '').toLowerCase() === 'completed',
    ).length;

    return [
      {
        id: 'total-employees',
        label: 'Team Employees',
        value: String(employees.length),
        subtitle: 'Assigned to your team',
        icon: Users,
      },
      {
        id: 'active-tasks',
        label: 'Active Tasks',
        value: String(activeTasks),
        subtitle: 'Assigned or in progress',
        icon: ClipboardCheck,
      },
      {
        id: 'pending-allocations',
        label: 'Pending Allocation',
        value: String(pendingTasks),
        subtitle: 'Ready for AI recommendations',
        icon: Clock,
      },
      {
        id: 'completed-tasks',
        label: 'Completed Tasks',
        value: String(completedTasks),
        subtitle: 'Finished by team',
        icon: CheckCircle2,
      },
    ];
  }, [employees, tasks]);

  const chartSegments = useMemo(() => {
    const counts = { Available: 0, Busy: 0, Unavailable: 0 };
    employees.forEach((emp) => {
      const status = (emp.availability_status || '').toLowerCase();
      if (status === 'available') counts.Available += 1;
      else if (status === 'busy') counts.Busy += 1;
      else counts.Unavailable += 1;
    });
    const total = employees.length || 1;
    return Object.entries(counts).map(([name, count]) => ({
      name,
      count,
      value: Math.round((count / total) * 100),
      fillColor: AVAILABILITY_COLORS[name] || '#747A72',
    }));
  }, [employees]);

  const recentTasks = useMemo(() => tasks.slice(0, 5), [tasks]);

  return (
    <div className="space-y-6">
      <WelcomeBanner
        title={`Welcome back, ${user?.firstName || user?.name || 'Manager'}`}
        subtitle="Team operations summary, pending AI allocations, and current capacity distribution."
        badgeText="Manager Overview"
        primaryAction={
          <Link
            to="/manager/ai-allocation"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--color-primary-hover)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2"
          >
            <Sparkles className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
            <span>Open AI Task Allocation</span>
          </Link>
        }
      />

      {loading ? (
        <LoadingState label="Loading manager overview..." rows={3} />
      ) : error ? (
        <ErrorState
          title="Could not load dashboard metrics"
          message={error}
          onRetry={handleRetry}
        />
      ) : (
        <>
          <section aria-label="Team summary statistics">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
              {stats.map((stat) => (
                <StatCard
                  key={stat.id}
                  label={stat.label}
                  value={stat.value}
                  subtitle={stat.subtitle}
                  icon={stat.icon}
                />
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <ChartCard
              title="Team Availability Distribution"
              subtitle="Live availability across your managed employees"
              className="lg:col-span-7"
              action={
                <Link
                  to="/manager/workload"
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-accent-soft)]"
                >
                  <span>View Workload</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              }
            >
              <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-around">
                <div className="relative h-56 w-56 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={chartSegments}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={64}
                        outerRadius={88}
                        paddingAngle={2}
                        strokeWidth={0}
                      >
                        {chartSegments.map((entry) => (
                          <Cell key={entry.name} fill={entry.fillColor} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val) => [`${val}%`, 'Team Share']}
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
                    <span className="text-3xl font-bold text-[var(--color-text)]">
                      {employees.length}
                    </span>
                    <span className="text-xs font-semibold text-[var(--color-muted)]">
                      Team Members
                    </span>
                  </div>
                </div>

                <div className="w-full max-w-xs space-y-2.5">
                  {chartSegments.map((segment) => (
                    <div
                      key={segment.name}
                      className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-4 py-2.5"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: segment.fillColor }}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-medium text-[var(--color-text)]">
                          {segment.name}
                        </span>
                      </div>
                      <span className="text-sm font-bold text-[var(--color-text)]">
                        {segment.count} ({segment.value}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </ChartCard>

            <ChartCard
              title="Recent Manager Tasks"
              subtitle="Latest tasks and allocation progress"
              className="lg:col-span-5"
              action={
                <Link
                  to="/manager/tasks"
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-accent-soft)]"
                >
                  <span>View All</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              }
            >
              {recentTasks.length === 0 ? (
                <p className="text-xs text-[var(--color-muted)]">
                  No tasks created yet. Open Task Management to create one.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--color-border)]">
                  {recentTasks.map((task) => {
                    const latestAlloc = task.allocations?.[0];
                    return (
                      <li
                        key={task.task_id}
                        className="flex items-start gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)]">
                          <UserCheck className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--color-text)]">
                            {task.task_title}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                            {latestAlloc
                              ? `Assigned to ${latestAlloc.employee_name || 'Employee'} · ${latestAlloc.progress?.progress_percentage ?? 0}%`
                              : 'Pending AI recommendation & allocation'}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </ChartCard>
          </div>
        </>
      )}
    </div>
  );
}
