import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CalendarClock, ClipboardList, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { PageHeader } from '../../components/common/PageHeader';
import { Button } from '../../components/ui/Button';
import { PriorityBadge } from '../../components/ui/PriorityBadge';
import { SearchInput } from '../../components/ui/SearchInput';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getMyTasks } from '../../services/tasksService';
import { formatPercent } from '../../utils/formatters';

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'unrecorded', label: 'Not Recorded' },
];

const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const dateOnlyFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
});

function formatLabel(value, fallback = '—') {
  if (!value) return fallback;
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatUpdatedAt(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? dateTimeFormat.format(date) : '—';
}

function formatDeadline(value) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? dateOnlyFormat.format(date) : null;
}

export function TaskProgress() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const loadTasks = useCallback(async (signal, epoch) => {
    const data = await getMyTasks({ signal });
    if (signal?.aborted || epoch !== requestEpochRef.current) return;
    if (!Array.isArray(data?.tasks)) {
      throw new Error('Unable to read assigned tasks.');
    }
    setTasks(data.tasks);
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await loadTasks(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load your task progress.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [loadTasks]);

  const handleRefresh = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await loadTasks(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load your task progress.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [loadTasks]);

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return tasks.filter((item) => {
      const progressStatus = item?.progress?.status
        ? String(item.progress.status).toLowerCase()
        : 'unrecorded';

      if (statusFilter !== 'all' && progressStatus !== statusFilter) {
        return false;
      }

      if (!query) return true;
      const title = String(item?.task?.task_title || '').toLowerCase();
      return title.includes(query);
    });
  }, [tasks, searchQuery, statusFilter]);

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Task Progress"
        subtitle="Track completion percentage, execution status, and latest updates for each assigned task."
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
              <span>Update in My Tasks</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        }
      />

      {loading ? (
        <LoadingState label="Loading your task progress..." rows={5} />
      ) : error ? (
        <ErrorState
          title="Unable to load task progress"
          message={error}
          onRetry={handleRefresh}
        />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No assigned tasks"
          description="Your task progress will appear here once your manager assigns a task to you."
        />
      ) : (
        <div className="space-y-4">
          {/* Search & Status Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks by name..."
              ariaLabel="Search task progress"
              className="w-full sm:max-w-xs"
            />
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter by progress status"
            >
              {STATUS_FILTERS.map((opt) => {
                const active = statusFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatusFilter(opt.value)}
                    className={`h-8 rounded-full px-3 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[var(--color-primary)] text-white'
                        : 'border border-[var(--color-border)] bg-[var(--bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No matching tasks"
              description="Try adjusting your search or status filter."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          ) : (
            <section
              aria-labelledby="task-progress-table"
              className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)]"
            >
              <div
                className="overflow-x-auto"
                role="region"
                aria-labelledby="task-progress-table"
                tabIndex={0}
              >
                <table
                  id="task-progress-table"
                  className="w-full min-w-[44rem] border-collapse text-left text-sm text-[var(--color-text)]"
                >
                  <thead>
                    <tr className="border-b border-[var(--color-border)] bg-[var(--bg-subtle)]/60 text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
                      <th scope="col" className="px-6 py-3.5">Task</th>
                      <th scope="col" className="px-4 py-3.5">Priority</th>
                      <th scope="col" className="px-4 py-3.5">Completion</th>
                      <th scope="col" className="px-4 py-3.5">Progress Status</th>
                      <th scope="col" className="px-6 py-3.5 text-right">Last Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {filteredTasks.map((item) => {
                      const { progress, task, allocation } = item;
                      const title = task?.task_title || 'Title unavailable';
                      const deadline = formatDeadline(task?.deadline);
                      const percentage = progress?.progress_percentage;
                      const hasPercentage = Number.isFinite(percentage);
                      const isOverdue =
                        String(progress?.status || '').toLowerCase() === 'overdue';

                      return (
                        <tr
                          key={allocation.allocation_id}
                          className="transition-colors hover:bg-[var(--bg-subtle)]/35"
                        >
                          <th scope="row" className="px-6 py-4 font-normal">
                            <p className="font-semibold text-[var(--color-text)] [overflow-wrap:anywhere]">
                              {title}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[var(--color-muted)]">
                              <span>
                                Allocation: {formatLabel(allocation?.allocation_status)}
                              </span>
                              {deadline && (
                                <span className="inline-flex items-center gap-1">
                                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                                  Due {deadline}
                                </span>
                              )}
                            </div>
                          </th>
                          <td className="px-4 py-4">
                            {task?.priority ? (
                              <PriorityBadge priority={formatLabel(task.priority)} />
                            ) : (
                              <span className="text-xs text-[var(--color-muted)]">—</span>
                            )}
                          </td>
                          <td className="px-4 py-4">
                            {hasPercentage ? (
                              <div className="w-36 space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-semibold tabular-nums text-[var(--color-text)]">
                                    {formatPercent(percentage)}
                                  </span>
                                </div>
                                <div
                                  role="progressbar"
                                  aria-label={title}
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  aria-valuenow={percentage}
                                  className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-border)]"
                                >
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      isOverdue
                                        ? 'bg-[var(--status-error-text)]'
                                        : 'bg-[var(--color-primary)]'
                                    }`}
                                    style={{ width: formatPercent(percentage) }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-[var(--color-muted)]">—</span>
                            )}
                          </td>
                          <td className="px-4 py-4">
                            {progress?.status ? (
                              <StatusBadge status={formatLabel(progress.status)} />
                            ) : (
                              <span className="text-xs text-[var(--color-muted)]">
                                No progress recorded
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-right text-xs text-[var(--color-text-secondary)]">
                            {formatUpdatedAt(progress?.updated_at)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
