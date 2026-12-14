import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, RefreshCw, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { PageHeader } from '../../components/common/PageHeader';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getManagerEmployees } from '../../services/managerEmployeesService';
import { getManagerAllocations } from '../../services/managerTasksService';

function formatLabel(value, fallback = '—') {
  if (!value) return fallback;
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getDisplayName(emp) {
  const raw = String(emp?.name || '').trim();
  if (raw && raw.toLowerCase() !== 'string') {
    return raw;
  }
  return emp?.email || 'Team Member';
}

function getInitials(name, email) {
  const source = (name && name.toLowerCase() !== 'string' ? name : '').trim() || (email || '').trim();
  if (!source) return 'EM';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function WorkloadMonitoring() {
  const [employees, setEmployees] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const fetchData = useCallback(async (signal, epoch) => {
    const [empData, allocData] = await Promise.all([
      getManagerEmployees(signal),
      getManagerAllocations(signal),
    ]);
    if (signal?.aborted || epoch !== requestEpochRef.current) return;
    setEmployees(Array.isArray(empData?.employees) ? empData.employees : []);
    setAllocations(Array.isArray(allocData?.allocations) ? allocData.allocations : []);
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await fetchData(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load team workload.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [fetchData]);

  const handleRefresh = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await fetchData(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load team workload.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [fetchData]);

  const allocationsByEmployee = useMemo(() => {
    const map = new Map();
    allocations.forEach((alloc) => {
      const allocStatus = (alloc.allocation_status || '').toLowerCase();
      if (allocStatus === 'cancelled') return;
      const list = map.get(alloc.employee_id) || [];
      list.push(alloc);
      map.set(alloc.employee_id, list);
    });
    return map;
  }, [allocations]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workload Monitoring"
        subtitle="Monitor real-time team capacity, assigned tasks, and employee execution progress."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {loading ? (
        <LoadingState label="Loading team workload and allocations..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Could not load workload data"
          message={error}
          onRetry={handleRefresh}
        />
      ) : employees.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No team employees found"
          description="No employees are currently assigned to your team."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {employees.map((emp) => {
            const displayName = getDisplayName(emp);
            const empAllocs = allocationsByEmployee.get(emp.employee_id) || [];
            const activeAllocs = empAllocs.filter(
              (a) => (a.allocation_status || '').toLowerCase() === 'active',
            );
            const assignedHours = activeAllocs.reduce(
              (sum, item) => sum + Number(item.estimated_hours || 0),
              0,
            );
            const capacity = Number(emp.weekly_capacity_hours || 0);
            const utilizationPct =
              capacity > 0 ? Math.round((assignedHours / capacity) * 100) : 0;
            const isOverloaded = capacity > 0 && utilizationPct >= 90;

            const avgProgress =
              empAllocs.length > 0
                ? Math.round(
                    empAllocs.reduce((sum, item) => {
                      const pct = item.progress?.progress_percentage;
                      if (pct !== null && pct !== undefined) return sum + Number(pct);
                      return (item.allocation_status || '').toLowerCase() === 'completed'
                        ? sum + 100
                        : sum;
                    }, 0) / empAllocs.length,
                  )
                : 0;

            return (
              <section
                key={emp.employee_id}
                className="rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Avatar
                      initials={getInitials(emp.name, emp.email)}
                      alt={displayName}
                      size="md"
                    />
                    <div>
                      <Link
                        to={`/manager/employees/${encodeURIComponent(emp.employee_id)}`}
                        className="text-sm font-bold text-[var(--color-text)] hover:text-[var(--color-primary)]"
                      >
                        {displayName}
                      </Link>
                      <p className="text-xs text-[var(--color-text-secondary)]">
                        {emp.job_role || 'Employee'}
                        {emp.department ? ` · ${emp.department}` : ''}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={formatLabel(emp.availability_status || 'unknown')} />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--color-text-secondary)]">
                        <Activity className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                        Active Load
                      </span>
                      <span className="font-bold text-[var(--color-text)]">
                        {assignedHours.toFixed(1)}h / {capacity > 0 ? `${capacity}h` : '—'}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--color-border)]">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isOverloaded
                            ? 'bg-[var(--status-error-text)]'
                            : 'bg-[var(--color-primary)]'
                        }`}
                        style={{ width: `${Math.min(100, utilizationPct)}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[var(--color-text-secondary)]">
                        Avg. Task Progress
                      </span>
                      <span className="font-bold text-[var(--color-primary)]">
                        {avgProgress}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--color-border)]">
                      <div
                        className="h-full rounded-full bg-[#7AB332] transition-all"
                        style={{ width: `${Math.min(100, avgProgress)}%` }}
                      />
                    </div>
                  </div>
                </div>

                {isOverloaded ? (
                  <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--status-error-text)]">
                    <AlertTriangle className="h-3 w-3" />
                    High workload utilization ({utilizationPct}%)
                  </p>
                ) : null}

                <div className="mt-4 border-t border-[var(--color-border)] pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                    Assigned Tasks ({empAllocs.length})
                  </p>
                  {empAllocs.length === 0 ? (
                    <p className="mt-1.5 text-xs text-[var(--color-muted)]">
                      No task allocations yet.
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {empAllocs.map((alloc) => {
                        const effectiveStatus =
                          alloc.progress?.status ||
                          (alloc.allocation_status === 'completed' ? 'completed' : 'pending');
                        const pct =
                          alloc.progress?.progress_percentage ??
                          (alloc.allocation_status === 'completed' ? 100 : 0);

                        return (
                          <li
                            key={alloc.allocation_id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[var(--color-text)]">
                                {alloc.task_title || 'Task'}
                              </p>
                              <p className="text-[11px] text-[var(--color-muted)]">
                                Progress: {pct}% &middot; {formatLabel(alloc.allocation_status)}
                              </p>
                            </div>
                            <StatusBadge status={formatLabel(effectiveStatus)} />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
