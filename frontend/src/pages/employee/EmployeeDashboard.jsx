import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';
import { DataTable } from '../../components/common/DataTable';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { ChartCard } from '../../components/dashboard/ChartCard';
import { StatCard } from '../../components/dashboard/StatCard';
import { WelcomeBanner } from '../../components/dashboard/WelcomeBanner';
import { Button } from '../../components/ui/Button';
import { PriorityBadge } from '../../components/ui/PriorityBadge';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import {
  getMyProfile,
  getMySkillRequests,
  getMySkills,
} from '../../services/profileService';
import { getMyTasks } from '../../services/tasksService';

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
 * Employee Dashboard powered by real FastAPI /api/tasks and /api/profile endpoints.
 */
export function EmployeeDashboard() {
  const { user } = useAuth();
  const [taskItems, setTaskItems] = useState([]);
  const [skills, setSkills] = useState([]);
  const [skillRequests, setSkillRequests] = useState([]);
  const [employeeProfile, setEmployeeProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const loadDashboard = useCallback(async (signal, epoch) => {
    const [tasksRes, skillsRes, requestsRes, profileRes] = await Promise.all([
      getMyTasks({ signal }),
      getMySkills(signal),
      getMySkillRequests(signal).catch((err) => {
        if (err?.name === 'AbortError') throw err;
        return { requests: [] };
      }),
      getMyProfile(signal).catch((err) => {
        if (err?.name === 'AbortError') throw err;
        return { employee: null };
      }),
    ]);

    if (signal?.aborted || epoch !== requestEpochRef.current) return;

    setTaskItems(Array.isArray(tasksRes?.tasks) ? tasksRes.tasks : []);
    setSkills(Array.isArray(skillsRes?.skills) ? skillsRes.skills : []);
    setSkillRequests(Array.isArray(requestsRes?.requests) ? requestsRes.requests : []);
    setEmployeeProfile(profileRes?.employee ?? null);
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await loadDashboard(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load your dashboard.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [loadDashboard]);

  const handleRetry = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await loadDashboard(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load your dashboard.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [loadDashboard]);

  const tableRows = useMemo(
    () =>
      taskItems.map((entry) => {
        const task = entry?.task || {};
        const progress = entry?.progress || null;
        const allocation = entry?.allocation || {};
        const effectiveStatus = progress?.status || task.task_status || 'pending';

        return {
          id: allocation.allocation_id || task.task_id,
          task_id: task.task_id,
          name: task.task_title || 'Untitled Task',
          priority: formatLabel(task.priority, 'Medium'),
          deadline: formatDate(task.deadline),
          status: formatLabel(effectiveStatus, 'Pending'),
          rawProgressStatus: String(effectiveStatus).toLowerCase(),
          allocationStatus: String(allocation.allocation_status || '').toLowerCase(),
          estimatedHours: Number(task.estimated_hours || 0),
        };
      }),
    [taskItems]
  );

  const stats = useMemo(() => {
    const completed = tableRows.filter((r) => r.rawProgressStatus === 'completed').length;
    const inProgress = tableRows.filter((r) => r.rawProgressStatus === 'in_progress').length;
    const pendingOrOverdue = tableRows.filter((r) =>
      ['pending', 'assigned', 'overdue'].includes(r.rawProgressStatus)
    ).length;

    return [
      {
        id: 'my-tasks',
        label: 'Assigned Tasks',
        value: String(tableRows.length),
        subtitle: 'Total allocations on your profile',
        icon: ClipboardList,
      },
      {
        id: 'completed',
        label: 'Completed',
        value: String(completed),
        subtitle: 'Finished deliverables',
        icon: CheckCircle2,
      },
      {
        id: 'in-progress',
        label: 'In Progress',
        value: String(inProgress),
        subtitle: 'Currently active work',
        icon: Clock,
      },
      {
        id: 'pending-work',
        label: 'Pending / Overdue',
        value: String(pendingOrOverdue),
        subtitle: 'Awaiting start or overdue',
        icon: CalendarClock,
      },
    ];
  }, [tableRows]);

  const skillSummary = useMemo(() => {
    const total = skills.length;
    const verified = skills.filter((s) => s.is_verified === true).length;
    const pendingRequests = skillRequests.filter((r) => r.status === 'pending').length;
    const verifiedPct = total > 0 ? Math.round((verified / total) * 100) : 0;

    return {
      total,
      verified,
      unverified: total - verified,
      pendingRequests,
      verifiedPct,
    };
  }, [skills, skillRequests]);

  const skillDonutData = useMemo(
    () => [
      { name: 'Verified', value: skillSummary.verified, color: '#244A32' },
      {
        name: 'Unverified / Remaining',
        value: skillSummary.total > 0 ? skillSummary.unverified : 1,
        color: '#E5E9E0',
      },
    ],
    [skillSummary]
  );

  const workloadSummary = useMemo(() => {
    const activeHours = tableRows
      .filter((r) => r.allocationStatus === 'active')
      .reduce((sum, r) => sum + r.estimatedHours, 0);
    const capacity = Number(employeeProfile?.weekly_capacity_hours || 0);
    const utilizationPct = capacity > 0 ? Math.round((activeHours / capacity) * 100) : 0;
    return { activeHours, capacity, utilizationPct };
  }, [tableRows, employeeProfile]);

  const taskColumns = [
    {
      key: 'name',
      header: 'Task Name',
      render: (row) => (
        <span className="font-semibold text-[var(--color-text)]">{row.name}</span>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      render: (row) => <PriorityBadge priority={row.priority} />,
    },
    {
      key: 'deadline',
      header: 'Deadline',
      render: (row) => (
        <span className="text-[var(--color-text-secondary)]">{row.deadline}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <WelcomeBanner
        title={`Welcome back, ${user?.firstName || user?.name || 'Team Member'}`}
        subtitle="Review your assigned deliverables, track skill verification, and manage your workload."
        badgeText="Employee Workspace"
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRetry}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
            <Link
              to="/employee/tasks"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--color-primary-hover)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2"
            >
              <span>View All Tasks</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        }
      />

      {loading ? (
        <LoadingState label="Loading your tasks and skill profile..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Could not load employee dashboard"
          message={error}
          onRetry={handleRetry}
        />
      ) : (
        <>
          <section aria-label="Personal task statistics">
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

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <ChartCard
              title="My Tasks"
              subtitle="Live deliverables allocated to your profile"
              className="xl:col-span-7"
              action={
                <Link
                  to="/employee/tasks"
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-accent-soft)]"
                >
                  <span>Open Task List</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              }
            >
              {tableRows.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="No tasks allocated yet"
                  description="You currently have 0 assigned tasks. Tasks allocated by your manager will appear here."
                />
              ) : (
                <DataTable
                  columns={taskColumns}
                  data={tableRows}
                  keyExtractor={(row) => row.id}
                  searchable
                  searchPlaceholder="Search assigned tasks..."
                  filterKey="status"
                  filterOptions={['In Progress', 'Pending', 'Completed', 'Overdue']}
                  pageSize={4}
                />
              )}
            </ChartCard>

            <ChartCard
              title="Verified Skill Profile"
              subtitle="Manager-verified competencies and pending requests"
              className="xl:col-span-5"
              action={
                <Link
                  to="/employee/profile"
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-accent-soft)]"
                >
                  <span>My Skills</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              }
            >
              <div className="flex flex-col items-center gap-6 sm:flex-row">
                <div className="relative h-40 w-40 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={skillDonutData}
                        dataKey="value"
                        cx="50%"
                        cy="50%"
                        startAngle={90}
                        endAngle={-270}
                        innerRadius={52}
                        outerRadius={68}
                        strokeWidth={0}
                      >
                        {skillDonutData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-bold text-[var(--color-text)]">
                      {skillSummary.verifiedPct}%
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--color-muted)]">
                      Verified
                    </span>
                  </div>
                </div>

                <div className="w-full flex-1 space-y-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--color-text)]">
                      <ShieldCheck className="h-4 w-4 text-[var(--color-primary)]" />
                      Verified Skills
                    </span>
                    <span className="text-xs font-bold text-[var(--color-text)]">
                      {skillSummary.verified} / {skillSummary.total}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-[var(--color-text)]">
                      Pending Skill Requests
                    </span>
                    <span className="text-xs font-bold text-[var(--color-primary)]">
                      {skillSummary.pendingRequests}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--color-text)]">
                      <TrendingUp className="h-4 w-4 text-[var(--color-primary)]" />
                      Active Load
                    </span>
                    <span className="text-xs font-bold text-[var(--color-text)]">
                      {workloadSummary.activeHours}h
                      {workloadSummary.capacity > 0
                        ? ` / ${workloadSummary.capacity}h (${workloadSummary.utilizationPct}%)`
                        : ''}
                    </span>
                  </div>
                </div>
              </div>
            </ChartCard>
          </div>

          <section className="flex flex-col justify-between gap-4 rounded-2xl border border-dashed border-[var(--color-border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:flex-row sm:items-center">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-accent)] text-[var(--color-primary)]">
                <Award className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--color-text)]">
                  Keep Your Skill Profile Updated
                </h2>
                <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
                  Submit skill requests in My Profile so your manager can verify them for AI task matching.
                </p>
              </div>
            </div>
            <Link
              to="/employee/profile"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--bg-canvas)] px-4 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-accent-soft)]"
            >
              <span>Request a Skill</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </section>
        </>
      )}
    </div>
  );
}
