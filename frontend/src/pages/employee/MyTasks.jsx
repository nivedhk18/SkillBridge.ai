import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  Loader2,
  RefreshCw,
  Save,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { PageHeader } from '../../components/common/PageHeader';
import { StatCard } from '../../components/dashboard/StatCard';
import { Button } from '../../components/ui/Button';
import { FilterDropdown } from '../../components/ui/FilterDropdown';
import { PriorityBadge } from '../../components/ui/PriorityBadge';
import { SearchInput } from '../../components/ui/SearchInput';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  createTaskProgress,
  getMyTaskDetail,
  getMyTasks,
  updateTaskProgress,
} from '../../services/tasksService';
import { formatPercent } from '../../utils/formatters';

const PROGRESS_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'overdue', label: 'Overdue' },
];

const ALLOCATION_FILTER_OPTIONS = [
  { value: 'All', label: 'All Allocations' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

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

function formatDateTime(value) {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLabel(value, fallback = 'Not specified') {
  if (!value) return fallback;
  return String(value)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getTaskId(item) {
  return item?.task?.task_id || item?.allocation?.task_id || null;
}

export function MyTasks() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [allocationFilter, setAllocationFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [progressInput, setProgressInput] = useState('0');
  const [statusInput, setStatusInput] = useState('pending');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');

  const detailAbortRef = useRef(null);
  const selectedTaskIdRef = useRef(null);

  const syncFormFromDetail = useCallback((detail) => {
    const existing = detail?.progress;
    if (existing) {
      setProgressInput(String(existing.progress_percentage ?? 0));
      setStatusInput(existing.status || 'pending');
    } else {
      setProgressInput('0');
      setStatusInput('pending');
    }
  }, []);

  useEffect(() => {
    selectedTaskIdRef.current = selectedTaskId;
  }, [selectedTaskId]);

  useEffect(() => {
    const controller = new AbortController();

    getMyTasks({
      allocationStatus: allocationFilter,
      signal: controller.signal,
    })
      .then(async (data) => {
        if (controller.signal.aborted) return;

        const list = Array.isArray(data?.tasks) ? data.tasks : [];
        setTasks(list);

        if (list.length === 0) {
          setSelectedTaskId(null);
          setSelectedDetail(null);
          setDetailError('');
          return;
        }

        const currentSelected = selectedTaskIdRef.current;
        const stillExists = list.some((item) => getTaskId(item) === currentSelected);
        const targetTaskId = stillExists ? currentSelected : getTaskId(list[0]);

        setSelectedTaskId(targetTaskId);
        if (targetTaskId) {
          setDetailLoading(true);
          setDetailError('');
          try {
            const detail = await getMyTaskDetail(targetTaskId, controller.signal);
            if (!controller.signal.aborted) {
              setSelectedDetail(detail);
              syncFormFromDetail(detail);
            }
          } catch (detailErr) {
            if (detailErr?.name !== 'AbortError' && !controller.signal.aborted) {
              setDetailError(detailErr?.message || 'Unable to load task details.');
              setSelectedDetail(null);
            }
          } finally {
            if (!controller.signal.aborted) {
              setDetailLoading(false);
            }
          }
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError' && !controller.signal.aborted) {
          setError(err?.message || 'Unable to load your assigned tasks.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [allocationFilter, reloadKey, syncFormFromDetail]);

  useEffect(() => {
    return () => {
      detailAbortRef.current?.abort();
    };
  }, []);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setError('');
    setSaveError('');
    setSaveSuccess('');
    setReloadKey((prev) => prev + 1);
  }, []);

  const handleAllocationFilterChange = useCallback((nextValue) => {
    setAllocationFilter(nextValue);
    setLoading(true);
    setError('');
    setSaveError('');
    setSaveSuccess('');
  }, []);

  const handleSelectTask = useCallback(
    async (taskId) => {
      if (!taskId) return;
      detailAbortRef.current?.abort();
      const controller = new AbortController();
      detailAbortRef.current = controller;

      setSelectedTaskId(taskId);
      setDetailLoading(true);
      setDetailError('');
      setSaveError('');
      setSaveSuccess('');

      try {
        const detail = await getMyTaskDetail(taskId, controller.signal);
        if (!controller.signal.aborted) {
          setSelectedDetail(detail);
          syncFormFromDetail(detail);
        }
      } catch (err) {
        if (err?.name !== 'AbortError' && !controller.signal.aborted) {
          setDetailError(err?.message || 'Unable to load task details.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      }
    },
    [syncFormFromDetail]
  );

  const handleProgressSubmit = async (event) => {
    event.preventDefault();
    if (saving || !selectedDetail) return;

    const targetTaskId = getTaskId(selectedDetail);
    if (!targetTaskId) return;

    setSaveError('');
    setSaveSuccess('');

    const trimmedPct = String(progressInput).trim();
    if (!/^\d+$/.test(trimmedPct)) {
      setSaveError('Progress percentage must be a whole number between 0 and 100.');
      return;
    }

    const parsedPct = Number.parseInt(trimmedPct, 10);
    if (parsedPct < 0 || parsedPct > 100) {
      setSaveError('Progress percentage must be between 0 and 100.');
      return;
    }

    const hasExistingProgress = Boolean(selectedDetail.progress);
    const payload = {
      progress_percentage: parsedPct,
      status: statusInput,
    };

    setSaving(true);
    try {
      const response = hasExistingProgress
        ? await updateTaskProgress(targetTaskId, payload)
        : await createTaskProgress(targetTaskId, payload);

      const savedProgress = response?.progress || null;

      setSelectedDetail((prev) =>
        prev ? { ...prev, progress: savedProgress } : prev
      );
      setTasks((prev) =>
        prev.map((item) =>
          getTaskId(item) === targetTaskId
            ? { ...item, progress: savedProgress }
            : item
        )
      );
      if (savedProgress) {
        setProgressInput(String(savedProgress.progress_percentage ?? parsedPct));
        setStatusInput(savedProgress.status || statusInput);
      }

      setSaveSuccess(
        hasExistingProgress
          ? 'Task progress updated successfully.'
          : 'Initial task progress recorded successfully.'
      );
    } catch (err) {
      setSaveError(err?.message || 'Unable to save task progress.');
    } finally {
      setSaving(false);
    }
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tasks;

    return tasks.filter((item) => {
      const title = String(item?.task?.task_title || '').toLowerCase();
      const desc = String(item?.task?.description || '').toLowerCase();
      const skillsMatch = (item?.required_skills || []).some((req) =>
        String(req?.skills?.skill_name || '').toLowerCase().includes(q)
      );
      return title.includes(q) || desc.includes(q) || skillsMatch;
    });
  }, [searchQuery, tasks]);

  const summary = useMemo(() => {
    const total = tasks.length;
    const active = tasks.filter(
      (item) => item?.allocation?.allocation_status === 'active'
    ).length;
    const inProgress = tasks.filter(
      (item) => item?.progress?.status === 'in_progress'
    ).length;
    const completed = tasks.filter(
      (item) => item?.progress?.status === 'completed'
    ).length;

    return { total, active, inProgress, completed };
  }, [tasks]);

  const headerActions = (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={handleRefresh}
        disabled={loading}
      >
        <RefreshCw
          className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
          aria-hidden="true"
        />
        <span>Refresh</span>
      </Button>
      <Link
        to="/employee/dashboard"
        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--color-text)] transition-colors duration-150 hover:bg-[var(--bg-subtle)]"
      >
        <ArrowLeft className="h-3.5 w-3.5 text-[var(--color-muted)]" aria-hidden="true" />
        <span>Back to Dashboard</span>
      </Link>
    </>
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="My Tasks"
          subtitle="View your assigned tasks, required skills, deadlines, and progress updates."
          actions={headerActions}
        />
        <LoadingState label="Loading your assigned tasks..." rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="My Tasks"
          subtitle="View your assigned tasks, required skills, deadlines, and progress updates."
          actions={headerActions}
        />
        <ErrorState
          title="Unable to load tasks"
          message={error}
          onRetry={handleRefresh}
        />
      </div>
    );
  }

  const activeAllocation =
    selectedDetail?.allocation?.allocation_status === 'active';

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Tasks"
        subtitle="View your assigned tasks, required skills, deadlines, and progress updates."
        actions={headerActions}
      />

      {/* Summary KPI Row */}
      <section aria-label="Task summary">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Assigned Tasks"
            value={summary.total}
            subtitle={allocationFilter === 'All' ? 'All allocations' : formatLabel(allocationFilter)}
            icon={ClipboardList}
          />
          <StatCard
            label="Active Allocations"
            value={summary.active}
            subtitle="Editable progress"
            trend="positive"
            icon={Layers}
          />
          <StatCard
            label="In Progress"
            value={summary.inProgress}
            subtitle="Active work"
            icon={Clock}
          />
          <StatCard
            label="Completed"
            value={summary.completed}
            subtitle="Marked done"
            trend="positive"
            icon={CheckCircle2}
          />
        </div>
      </section>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search by task title, description, or skill..."
          ariaLabel="Search assigned tasks"
          className="w-full sm:max-w-sm"
        />
        <FilterDropdown
          label="Filter by allocation status"
          value={allocationFilter}
          onChange={handleAllocationFilterChange}
          options={ALLOCATION_FILTER_OPTIONS}
          showIcon
        />
      </div>

      {tasks.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No assigned tasks found"
          description={
            allocationFilter === 'All'
              ? 'You currently have no tasks assigned to your employee profile.'
              : `No tasks found with allocation status "${allocationFilter}".`
          }
          action={
            allocationFilter !== 'All' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleAllocationFilterChange('All')}
              >
                Show All Allocations
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Task List Column */}
          <section
            aria-label="Assigned task list"
            className="space-y-3 xl:col-span-7"
          >
            {filteredTasks.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No matching tasks"
                description="Try clearing or adjusting your search query."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSearchQuery('')}
                  >
                    Clear Search
                  </Button>
                }
              />
            ) : (
              filteredTasks.map((item) => {
                const taskId = getTaskId(item);
                const task = item?.task;
                const allocation = item?.allocation;
                const progress = item?.progress;
                const isSelected = taskId === selectedTaskId;
                const pct = progress?.progress_percentage ?? 0;
                const displayStatus = progress?.status
                  ? formatLabel(progress.status)
                  : formatLabel(task?.task_status || allocation?.allocation_status);

                return (
                  <button
                    key={allocation?.allocation_id || taskId}
                    type="button"
                    onClick={() => handleSelectTask(taskId)}
                    className={`w-full rounded-2xl border p-5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] ${
                      isSelected
                        ? 'border-[var(--color-primary)] bg-[var(--color-accent-soft)]/45 shadow-[var(--shadow-card)]'
                        : 'border-[var(--color-border)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)] hover:border-[var(--color-border-strong)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h2 className="text-base font-bold text-[var(--color-text)]">
                          {task?.task_title || 'Untitled Task'}
                        </h2>
                        {task?.description && (
                          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--color-text-secondary)]">
                            {task.description}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {task?.priority && (
                          <PriorityBadge priority={formatLabel(task.priority)} />
                        )}
                        <StatusBadge status={displayStatus} />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--color-muted)]">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatDate(task?.deadline)}
                        </span>
                        {task?.estimated_hours != null && (
                          <span>{task.estimated_hours}h est.</span>
                        )}
                        <span className="rounded-full border border-[var(--color-border)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-text-secondary)]">
                          Allocation: {formatLabel(allocation?.allocation_status)}
                        </span>
                      </div>

                      <span className="font-bold text-[var(--color-primary)]">
                        {formatPercent(pct)}
                      </span>
                    </div>

                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-200"
                        style={{ width: `${Math.max(0, Math.min(100, Number(pct) || 0))}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </section>

          {/* Task Detail & Progress Update Column */}
          <section
            aria-label="Selected task details and progress"
            className="xl:col-span-5"
          >
            <div className="sticky top-22 rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
              {detailLoading ? (
                <LoadingState label="Loading task details..." rows={4} />
              ) : detailError ? (
                <ErrorState
                  title="Unable to load task details"
                  message={detailError}
                  onRetry={() => handleSelectTask(selectedTaskId)}
                />
              ) : !selectedDetail ? (
                <EmptyState
                  icon={ClipboardList}
                  title="Select a task"
                  description="Choose a task from the list to view requirements and update your progress."
                />
              ) : (
                <div className="space-y-5">
                  <div className="border-b border-[var(--color-border)] pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--color-primary)] uppercase">
                        {formatLabel(selectedDetail.allocation?.allocation_status)} Allocation
                      </span>
                      {selectedDetail.task?.priority && (
                        <PriorityBadge priority={formatLabel(selectedDetail.task.priority)} />
                      )}
                    </div>
                    <h2 className="mt-2.5 text-lg font-bold tracking-tight text-[var(--color-text)]">
                      {selectedDetail.task?.task_title || 'Untitled Task'}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                      {selectedDetail.task?.description || 'No description provided.'}
                    </p>
                  </div>

                  {/* Task Metadata Grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3">
                      <p className="text-[11px] font-semibold text-[var(--color-muted)] uppercase">
                        Task Status
                      </p>
                      <p className="mt-1 text-sm font-bold text-[var(--color-text)]">
                        {formatLabel(selectedDetail.task?.task_status)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3">
                      <p className="text-[11px] font-semibold text-[var(--color-muted)] uppercase">
                        Deadline
                      </p>
                      <p className="mt-1 text-sm font-bold text-[var(--color-text)]">
                        {formatDate(selectedDetail.task?.deadline)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3">
                      <p className="text-[11px] font-semibold text-[var(--color-muted)] uppercase">
                        Difficulty
                      </p>
                      <p className="mt-1 text-sm font-bold text-[var(--color-text)]">
                        {formatLabel(selectedDetail.task?.difficulty)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3">
                      <p className="text-[11px] font-semibold text-[var(--color-muted)] uppercase">
                        Estimated Hours
                      </p>
                      <p className="mt-1 text-sm font-bold text-[var(--color-text)]">
                        {selectedDetail.task?.estimated_hours != null
                          ? `${selectedDetail.task.estimated_hours} hrs`
                          : 'Not specified'}
                      </p>
                    </div>
                  </div>

                  {/* Required Skills */}
                  <div>
                    <h3 className="text-xs font-bold tracking-wider text-[var(--color-muted)] uppercase">
                      Required Skills
                    </h3>
                    {selectedDetail.required_skills?.length > 0 ? (
                      <ul className="mt-2.5 space-y-2">
                        {selectedDetail.required_skills.map((req) => (
                          <li
                            key={req.id || req.skill_id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[var(--color-text)]">
                                {req.skills?.skill_name || 'Skill'}
                              </p>
                              {req.skills?.category && (
                                <p className="text-[11px] text-[var(--color-muted)]">
                                  {req.skills.category}
                                </p>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold">
                              {req.minimum_proficiency && (
                                <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--color-text)] ring-1 ring-[var(--color-border)]">
                                  {formatLabel(req.minimum_proficiency)}
                                </span>
                              )}
                              {req.importance && (
                                <span className="rounded-full bg-[var(--color-accent-soft)] px-2 py-0.5 text-[var(--color-primary)]">
                                  {formatLabel(req.importance)}
                                </span>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 rounded-xl border border-dashed border-[var(--color-border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--color-muted)]">
                        No required skills specified for this task.
                      </p>
                    )}
                  </div>

                  {/* Progress Form */}
                  <div className="border-t border-[var(--color-border)] pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold tracking-wider text-[var(--color-muted)] uppercase">
                        {selectedDetail.progress ? 'Update Progress' : 'Record Initial Progress'}
                      </h3>
                      {selectedDetail.progress?.updated_at && (
                        <span className="text-[11px] text-[var(--color-muted)]">
                          Updated {formatDateTime(selectedDetail.progress.updated_at)}
                        </span>
                      )}
                    </div>

                    {!activeAllocation && (
                      <div className="mt-3 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-warning-text)]">
                        Progress can only be created or updated for an active allocation.
                      </div>
                    )}

                    {saveError && (
                      <div
                        role="alert"
                        className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-error-text)]"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{saveError}</span>
                      </div>
                    )}

                    {saveSuccess && (
                      <div
                        role="status"
                        className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-success-text)]"
                      >
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{saveSuccess}</span>
                      </div>
                    )}

                    <form onSubmit={handleProgressSubmit} className="mt-3 space-y-3.5">
                      <div>
                        <label
                          htmlFor="task-progress-percentage"
                          className="block text-xs font-semibold text-[var(--color-text)]"
                        >
                          Progress Percentage (0–100)
                        </label>
                        <input
                          id="task-progress-percentage"
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          disabled={!activeAllocation || saving}
                          value={progressInput}
                          onChange={(e) => {
                            setProgressInput(e.target.value);
                            setSaveError('');
                            setSaveSuccess('');
                          }}
                          className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 text-sm font-semibold text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-2 focus:outline-[var(--color-accent)]/60 disabled:cursor-not-allowed disabled:opacity-60"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="task-progress-status"
                          className="block text-xs font-semibold text-[var(--color-text)]"
                        >
                          Progress Status
                        </label>
                        <select
                          id="task-progress-status"
                          disabled={!activeAllocation || saving}
                          value={statusInput}
                          onChange={(e) => {
                            setStatusInput(e.target.value);
                            setSaveError('');
                            setSaveSuccess('');
                          }}
                          className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 text-sm font-semibold text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-2 focus:outline-[var(--color-accent)]/60 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {PROGRESS_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <Button
                        type="submit"
                        disabled={!activeAllocation || saving}
                        className="w-full"
                      >
                        {saving ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Saving...</span>
                          </>
                        ) : (
                          <>
                            <Save className="h-4 w-4" aria-hidden="true" />
                            <span>
                              {selectedDetail.progress ? 'Update Progress' : 'Save Initial Progress'}
                            </span>
                          </>
                        )}
                      </Button>
                    </form>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
