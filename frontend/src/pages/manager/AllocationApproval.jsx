import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { PageHeader } from '../../components/common/PageHeader';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getManagerTasksOverview } from '../../services/managerTasksService';

function formatLabel(value, fallback = '—') {
  if (!value) return fallback;
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function AllocationApproval() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedTaskIds, setExpandedTaskIds] = useState(() => new Set());

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const fetchTasks = useCallback(async (signal, epoch) => {
    const data = await getManagerTasksOverview(signal);
    if (signal?.aborted || epoch !== requestEpochRef.current) return;
    setTasks(Array.isArray(data?.tasks) ? data.tasks : []);
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await fetchTasks(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load tasks awaiting allocation.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [fetchTasks]);

  const handleRefresh = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await fetchTasks(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load tasks awaiting allocation.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [fetchTasks]);

  const allocatedTasks = useMemo(
    () => tasks.filter((t) => (t?.allocations || []).length > 0),
    [tasks],
  );

  const toggleExpand = (taskId) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approved Allocations"
        subtitle="Review approved and allocated tasks along with assignee progress."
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
        <LoadingState label="Loading allocated tasks..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Could not load allocation queue"
          message={error}
          onRetry={handleRefresh}
        />
      ) : (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-base font-bold text-[var(--color-text)]">
              Approved &amp; Allocated ({allocatedTasks.length})
            </h2>
            {allocatedTasks.length === 0 ? (
              <p className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--color-muted)]">
                No tasks have been allocated yet.
              </p>
            ) : (
              <div className="overflow-hidden rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)]">
                <div className="divide-y divide-[var(--color-border)]">
                  {allocatedTasks.map((task) => {
                    const latest = task.allocations[0];
                    const isExpanded = expandedTaskIds.has(task.task_id);
                    const allocations = Array.isArray(task.allocations) ? task.allocations : [];

                    return (
                      <div key={task.task_id} className="px-5 py-4">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-semibold text-[var(--color-text)]">
                              {task.task_title}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                              <UserCheck className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                              Assigned to{' '}
                              <strong className="font-medium text-[var(--color-text)]">
                                {latest?.employee_name || latest?.employee_email || 'Team Member'}
                              </strong>
                              {' · '}
                              Progress: {latest?.progress?.progress_percentage ?? 0}% (
                              {formatLabel(latest?.progress?.status || 'pending')})
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={formatLabel(task.task_status)} />
                            <button
                              type="button"
                              onClick={() => toggleExpand(task.task_id)}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border)] px-3 py-1 text-xs font-medium text-[var(--color-text)] transition-colors hover:bg-[var(--bg-subtle)]"
                            >
                              <span>{isExpanded ? 'Hide' : 'Monitor'}</span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-4 border-t border-[var(--color-border)] pt-4">
                            <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                              Allocations &amp; Employee Progress
                            </p>
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                              {allocations.map((alloc) => {
                                const pct = alloc.progress?.progress_percentage ?? 0;
                                const progStatus = alloc.progress?.status || 'pending';
                                const isOverdue = progStatus === 'overdue';
                                const updatedText = formatDate(alloc.progress?.updated_at);

                                return (
                                  <div
                                    key={alloc.allocation_id}
                                    className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-[var(--color-text)]">
                                          <UserCheck className="h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]" />
                                          {alloc.employee_name || alloc.employee_email || 'Team Member'}
                                        </p>
                                        <p className="truncate text-[11px] text-[var(--color-text-secondary)]">
                                          {alloc.employee_job_role || 'Employee'}
                                          {alloc.employee_department
                                            ? ` · ${alloc.employee_department}`
                                            : ''}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <StatusBadge
                                          status={formatLabel(alloc.allocation_status)}
                                          showDot={false}
                                        />
                                        <StatusBadge status={formatLabel(progStatus)} />
                                      </div>
                                    </div>

                                    <div className="mt-3">
                                      <div className="flex items-center justify-between text-[11px]">
                                        <span className="inline-flex items-center gap-1 font-medium text-[var(--color-text-secondary)]">
                                          {isOverdue ? (
                                            <AlertTriangle className="h-3 w-3 text-[var(--status-error-text)]" />
                                          ) : null}
                                          Progress
                                        </span>
                                        <span className="font-bold text-[var(--color-text)]">
                                          {pct}%
                                        </span>
                                      </div>
                                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-border)]">
                                        <div
                                          className={`h-full rounded-full transition-all ${
                                            isOverdue
                                              ? 'bg-[var(--status-error-text)]'
                                              : 'bg-[var(--color-primary)]'
                                          }`}
                                          style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                                        />
                                      </div>
                                      <p className="mt-1.5 text-[10px] text-[var(--color-muted)]">
                                        {updatedText
                                          ? `Last updated ${updatedText}`
                                          : 'Employee has not logged progress yet'}
                                      </p>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
