import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { Button } from '../../components/ui/Button';
import { PriorityBadge } from '../../components/ui/PriorityBadge';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getMyTasks } from '../../services/tasksService';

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

function formatMonthYear(value) {
  if (!value) return 'Undated';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Undated';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
  });
}

function getTimelineDotClass(allocationStatus, progressStatus) {
  const alloc = String(allocationStatus || '').toLowerCase();
  const prog = String(progressStatus || '').toLowerCase();
  if (alloc === 'completed' || prog === 'completed') {
    return 'bg-[#1E5631] ring-4 ring-[var(--status-success-bg)]';
  }
  if (alloc === 'active') {
    return 'bg-[var(--color-primary)] ring-4 ring-[var(--color-accent-soft)]';
  }
  return 'bg-[var(--color-muted)] ring-4 ring-[var(--bg-subtle)]';
}

/**
 * Minimal chronological activity timeline for Employee Assignment History.
 */
export function AssignmentHistory() {
  const [taskItems, setTaskItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const loadAssignments = useCallback(async (signal, epoch) => {
    const data = await getMyTasks({ signal });
    if (signal?.aborted || epoch !== requestEpochRef.current) return;
    setTaskItems(Array.isArray(data?.tasks) ? data.tasks : []);
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await loadAssignments(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load your assignment history.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [loadAssignments]);

  const handleRefresh = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await loadAssignments(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load your assignment history.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [loadAssignments]);

  const normalizedAssignments = useMemo(
    () =>
      taskItems
        .map((entry) => {
          const allocation = entry?.allocation || {};
          const task = entry?.task || {};
          const progress = entry?.progress || null;
          const requiredSkills = Array.isArray(entry?.required_skills)
            ? entry.required_skills
            : [];

          const allocationStatus = String(
            allocation.allocation_status || 'unknown'
          ).toLowerCase();
          const progressStatus = progress?.status
            ? String(progress.status).toLowerCase()
            : null;
          const isCompleted =
            allocationStatus === 'completed' ||
            progressStatus === 'completed' ||
            String(task.task_status || '').toLowerCase() === 'completed';

          return {
            allocationId: String(allocation.allocation_id || task.task_id || ''),
            taskId: task.task_id ? String(task.task_id) : null,
            taskTitle: task.task_title || 'Untitled Task',
            description: task.description || null,
            priority: task.priority || null,
            difficulty: task.difficulty || null,
            estimatedHours: task.estimated_hours ?? null,
            deadline: task.deadline || null,
            taskStatus: task.task_status || null,
            assignedAt: allocation.assigned_at || null,
            allocationStatus,
            progressPercentage:
              progress?.progress_percentage !== null &&
              progress?.progress_percentage !== undefined
                ? Number(progress.progress_percentage)
                : null,
            progressStatus,
            progressUpdatedAt: progress?.updated_at || null,
            completionDate: isCompleted ? progress?.updated_at || null : null,
            requiredSkills,
          };
        })
        .sort((a, b) => {
          const timeA = a.assignedAt ? new Date(a.assignedAt).getTime() : 0;
          const timeB = b.assignedAt ? new Date(b.assignedAt).getTime() : 0;
          return timeB - timeA;
        }),
    [taskItems]
  );

  const statusFilterOptions = useMemo(() => {
    const base = ['all', 'active', 'completed'];
    const extras = new Set();
    normalizedAssignments.forEach((item) => {
      if (
        item.allocationStatus &&
        !base.includes(item.allocationStatus) &&
        item.allocationStatus !== 'unknown'
      ) {
        extras.add(item.allocationStatus);
      }
    });
    if (extras.size === 0) extras.add('cancelled');
    return [...base, ...Array.from(extras).sort()];
  }, [normalizedAssignments]);

  const filteredAssignments = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return normalizedAssignments.filter((item) => {
      if (statusFilter !== 'all' && item.allocationStatus !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const searchable = [item.taskTitle, item.description]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return searchable.includes(query);
    });
  }, [normalizedAssignments, searchQuery, statusFilter]);

  const groupedByMonth = useMemo(() => {
    const groups = [];
    const groupMap = new Map();

    filteredAssignments.forEach((item) => {
      const label = formatMonthYear(item.assignedAt);
      let list = groupMap.get(label);
      if (!list) {
        list = [];
        groupMap.set(label, list);
        groups.push({ label, items: list });
      }
      list.push(item);
    });

    return groups;
  }, [filteredAssignments]);

  const toggleExpand = (allocationId) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(allocationId)) next.delete(allocationId);
      else next.add(allocationId);
      return next;
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8 py-2">
      {/* Clean Unboxed Header */}
      <header className="space-y-5 border-b border-[var(--color-border)] pb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-3xl">
              Assignment History
            </h1>
            <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
              Track your previous and current task assignments, timelines, and delivery outcomes.
            </p>
          </div>
          <Button
            variant="tertiary"
            size="sm"
            onClick={handleRefresh}
            disabled={loading}
            className="self-start"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>

        {/* Compact Integrated Search & Status Filters */}
        {!loading && !error && normalizedAssignments.length > 0 && (
          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by task name..."
                aria-label="Search assignment history"
                className="h-9 w-full rounded-full border border-[var(--color-border)] bg-transparent pr-8 pl-8 text-xs text-[var(--color-text)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-primary)] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-[var(--color-muted)] hover:text-[var(--color-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by assignment status">
              {statusFilterOptions.map((option) => {
                const isSelected = statusFilter === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setStatusFilter(option)}
                    className={`h-8 rounded-full px-3 text-xs font-medium transition-colors ${
                      isSelected
                        ? 'bg-[var(--color-primary)] text-white'
                        : 'text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)]'
                    }`}
                  >
                    {option === 'all' ? 'All' : formatLabel(option)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      {loading ? (
        <LoadingState label="Loading your assignment timeline..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Could not load assignment history"
          message={error}
          onRetry={handleRefresh}
        />
      ) : normalizedAssignments.length === 0 ? (
        <EmptyState
          icon={History}
          title="No assignment history yet"
          description="Your current and past task assignments will appear here chronologically once assigned by your manager."
        />
      ) : filteredAssignments.length === 0 ? (
        <EmptyState
          icon={History}
          title="No matching assignments"
          description="Try clearing your search term or switching the status filter."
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
        <div className="space-y-10">
          {groupedByMonth.map((group) => (
            <section key={group.label} aria-label={group.label}>
              <h2 className="mb-5 text-xs font-semibold tracking-wider text-[var(--color-muted)] uppercase">
                {group.label}
              </h2>

              <ol className="relative ml-2 border-l border-[var(--color-border)] pl-6 sm:pl-8">
                {group.items.map((item) => {
                  const isExpanded = expandedIds.has(item.allocationId);
                  const assignedDate = formatDate(item.assignedAt) || 'Unknown date';
                  const deadlineDate = formatDate(item.deadline);
                  const completionDate = formatDate(item.completionDate);
                  const hasProgress = item.progressPercentage !== null;

                  return (
                    <li
                      key={item.allocationId}
                      className="relative pb-7 last:pb-0"
                    >
                      {/* Timeline Node */}
                      <span
                        aria-hidden="true"
                        className={`absolute top-1.5 -left-[29px] h-2.5 w-2.5 rounded-full sm:-left-[37px] ${getTimelineDotClass(
                          item.allocationStatus,
                          item.progressStatus
                        )}`}
                      />

                      <div className="border-b border-[var(--color-border)]/70 pb-6 last:border-b-0 last:pb-0">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <h3 className="text-base font-semibold text-[var(--color-text)]">
                                {item.taskTitle}
                              </h3>
                              <StatusBadge
                                status={formatLabel(item.allocationStatus)}
                                showDot={false}
                              />
                              {item.progressStatus && (
                                <StatusBadge status={formatLabel(item.progressStatus)} />
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-muted)]">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                                Assigned {assignedDate}
                              </span>
                              {deadlineDate && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                  Due {deadlineDate}
                                </span>
                              )}
                              {completionDate && (
                                <span className="font-medium text-[#1E5631]">
                                  Completed {completionDate}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-4 shrink-0">
                            {hasProgress && (
                              <div className="w-28">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-[var(--color-muted)]">Progress</span>
                                  <span className="font-semibold text-[var(--color-text)]">
                                    {item.progressPercentage}%
                                  </span>
                                </div>
                                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[var(--color-border)]">
                                  <div
                                    className="h-full rounded-full bg-[var(--color-primary)] transition-all"
                                    style={{
                                      width: `${Math.max(
                                        0,
                                        Math.min(100, item.progressPercentage)
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => toggleExpand(item.allocationId)}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline"
                            >
                              <span>{isExpanded ? 'Hide' : 'Details'}</span>
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Lightweight Expandable Inline Details */}
                        {isExpanded && (
                          <div className="mt-4 space-y-3 border-l-2 border-[var(--color-accent)] pl-4 text-xs text-[var(--color-text-secondary)]">
                            {item.description && (
                              <p className="leading-relaxed text-[var(--color-text)]">
                                {item.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                              {item.priority && (
                                <span className="inline-flex items-center gap-1.5">
                                  Priority: <PriorityBadge priority={formatLabel(item.priority)} />
                                </span>
                              )}
                              {item.difficulty && (
                                <span>
                                  Difficulty:{' '}
                                  <strong className="font-medium text-[var(--color-text)]">
                                    {formatLabel(item.difficulty)}
                                  </strong>
                                </span>
                              )}
                              {item.estimatedHours !== null && (
                                <span>
                                  Estimated:{' '}
                                  <strong className="font-medium text-[var(--color-text)]">
                                    {item.estimatedHours}h
                                  </strong>
                                </span>
                              )}
                              {item.progressUpdatedAt && (
                                <span>
                                  Last progress update: {formatDate(item.progressUpdatedAt)}
                                </span>
                              )}
                            </div>

                            {item.requiredSkills.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] text-[var(--color-muted)]">
                                  Required skills:
                                </span>
                                {item.requiredSkills.map((req) => (
                                  <span
                                    key={req.id || req.skill_id}
                                    className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-text)]"
                                  >
                                    {req.skills?.skill_name || 'Skill'}
                                  </span>
                                ))}
                              </div>
                            )}

                            {item.allocationStatus === 'active' && (
                              <div className="pt-1">
                                <Link
                                  to="/employee/tasks"
                                  className="font-semibold text-[var(--color-primary)] hover:underline"
                                >
                                  Open in My Tasks &rarr;
                                </Link>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
