import { SkillCatalogPicker } from '../../components/common/SkillCatalogPicker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { PageHeader } from '../../components/common/PageHeader';
import { Button } from '../../components/ui/Button';
import { FilterDropdown } from '../../components/ui/FilterDropdown';
import { PriorityBadge } from '../../components/ui/PriorityBadge';
import { SearchInput } from '../../components/ui/SearchInput';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getManagerAvailableSkills } from '../../services/managerEmployeesService';
import {
  createManagerTask,
  getManagerTasksOverview,
  updateManagerTask,
} from '../../services/managerTasksService';

const STATUS_FILTER_OPTIONS = [
  { label: 'All Statuses', value: 'all' },
  { label: 'Pending', value: 'pending' },
  { label: 'Assigned', value: 'assigned' },
  { label: 'In Progress', value: 'in_progress' },
  { label: 'Completed', value: 'completed' },
  { label: 'Cancelled', value: 'cancelled' },
  { label: 'Overdue Progress', value: 'overdue' },
];

const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'critical', label: 'Critical' },
];

const DIFFICULTY_OPTIONS = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

const TASK_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const PROFICIENCY_OPTIONS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'expert', label: 'Expert' },
];

const IMPORTANCE_OPTIONS = [
  { value: 'optional', label: 'Optional' },
  { value: 'important', label: 'Important' },
  { value: 'essential', label: 'Essential' },
];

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

function toDateInputValue(value) {
  if (!value) return '';
  const str = String(value);
  return str.length >= 10 ? str.slice(0, 10) : str;
}

export function TaskManagement() {
  const [tasks, setTasks] = useState([]);
  const [availableSkills, setAvailableSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createPriority, setCreatePriority] = useState('medium');
  const [createDifficulty, setCreateDifficulty] = useState('medium');
  const [createHours, setCreateHours] = useState('');
  const [createDeadline, setCreateDeadline] = useState('');
  const [createSkills, setCreateSkills] = useState([]);
  const [pendingSkillId, setPendingSkillId] = useState('');
  const [pendingProficiency, setPendingProficiency] = useState('intermediate');
  const [pendingImportance, setPendingImportance] = useState('important');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Edit modal state
  const [editingTask, setEditingTask] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPriority, setEditPriority] = useState('medium');
  const [editDifficulty, setEditDifficulty] = useState('medium');
  const [editHours, setEditHours] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const [editStatus, setEditStatus] = useState('pending');
  const [editSkills, setEditSkills] = useState([]);
  const [editPendingSkillId, setEditPendingSkillId] = useState('');
  const [editPendingProficiency, setEditPendingProficiency] = useState('intermediate');
  const [editPendingImportance, setEditPendingImportance] = useState('important');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  const [bannerMessage, setBannerMessage] = useState('');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const fetchAll = useCallback(async (signal, epoch) => {
    const [overviewData, catalogData] = await Promise.all([
      getManagerTasksOverview(signal),
      getManagerAvailableSkills(signal),
    ]);

    if (signal?.aborted || epoch !== requestEpochRef.current) return;

    setTasks(Array.isArray(overviewData?.tasks) ? overviewData.tasks : []);
    setAvailableSkills(Array.isArray(catalogData?.skills) ? catalogData.skills : []);
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await fetchAll(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load manager tasks.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [fetchAll]);

  const handleRefresh = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await fetchAll(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load manager tasks.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [fetchAll]);

  const summaryCounts = useMemo(() => {
    let pending = 0;
    let active = 0;
    let completed = 0;
    let overdue = 0;

    tasks.forEach((task) => {
      const status = (task?.task_status || '').toLowerCase();
      if (status === 'pending') pending += 1;
      else if (status === 'assigned' || status === 'in_progress') active += 1;
      else if (status === 'completed') completed += 1;

      const hasOverdueProgress = (task?.allocations || []).some(
        (alloc) => (alloc?.progress?.status || '').toLowerCase() === 'overdue',
      );
      if (hasOverdueProgress) overdue += 1;
    });

    return {
      total: tasks.length,
      pending,
      active,
      completed,
      overdue,
    };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (statusFilter === 'overdue') {
        const hasOverdue = (task?.allocations || []).some(
          (alloc) => (alloc?.progress?.status || '').toLowerCase() === 'overdue',
        );
        if (!hasOverdue) return false;
      } else if (statusFilter !== 'all') {
        if ((task?.task_status || '').toLowerCase() !== statusFilter) return false;
      }

      if (!query) return true;
      const haystack = [
        task?.task_title,
        task?.description,
        task?.priority,
        ...(task?.allocations || []).map((a) => a?.employee_name),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [tasks, searchQuery, statusFilter]);

  const remainingCatalogSkills = useMemo(() => {
    const chosenIds = new Set(createSkills.map((item) => item.skill_id));
    return availableSkills
      .filter((s) => !chosenIds.has(s.skill_id))
      .sort((a, b) => (a.skill_name || '').localeCompare(b.skill_name || ''));
  }, [availableSkills, createSkills]);

  const effectiveSkillId = useMemo(() => {
    if (
      pendingSkillId &&
      remainingCatalogSkills.some((s) => s.skill_id === pendingSkillId)
    ) {
      return pendingSkillId;
    }
    return remainingCatalogSkills[0]?.skill_id || '';
  }, [pendingSkillId, remainingCatalogSkills]);

  const remainingEditCatalogSkills = useMemo(() => {
    const chosenIds = new Set(editSkills.map((item) => item.skill_id));
    return availableSkills
      .filter((skill) => !chosenIds.has(skill.skill_id))
      .sort((a, b) => (a.skill_name || '').localeCompare(b.skill_name || ''));
  }, [availableSkills, editSkills]);

  const effectiveEditSkillId = useMemo(() => {
    if (
      editPendingSkillId &&
      remainingEditCatalogSkills.some((skill) => skill.skill_id === editPendingSkillId)
    ) {
      return editPendingSkillId;
    }
    return remainingEditCatalogSkills[0]?.skill_id || '';
  }, [editPendingSkillId, remainingEditCatalogSkills]);

  const openCreateModal = () => {
    setCreateError('');
    setCreateTitle('');
    setCreateDescription('');
    setCreatePriority('medium');
    setCreateDifficulty('medium');
    setCreateHours('');
    setCreateDeadline('');
    setCreateSkills([]);
    setPendingSkillId('');
    setPendingProficiency('intermediate');
    setPendingImportance('important');
    setCreateOpen(true);
  };

  const handleAddRequiredSkillRow = (skill) => {
    if (!skill || createSkills.some((item) => item.skill_id === skill.skill_id)) return;
    setCreateSkills((prev) => [
      ...prev,
      {
        skill_id: skill.skill_id,
        skill_name: skill.skill_name,
        minimum_proficiency: pendingProficiency,
        importance: pendingImportance,
      },
    ]);
    setPendingSkillId('');
  };

  const handleRemoveRequiredSkillRow = (skillId) => {
    setCreateSkills((prev) => prev.filter((item) => item.skill_id !== skillId));
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    setCreateError('');

    const title = createTitle.trim();
    if (!title) {
      setCreateError('Task title is required.');
      return;
    }

    let estimatedHoursValue = null;
    if (createHours.trim() !== '') {
      const parsed = Number(createHours);
      if (Number.isNaN(parsed) || parsed <= 0) {
        setCreateError('Estimated hours must be greater than 0.');
        return;
      }
      estimatedHoursValue = parsed;
    }

    setCreating(true);
    try {
      const result = await createManagerTask({
        task_title: title,
        description: createDescription.trim() || null,
        priority: createPriority,
        difficulty: createDifficulty || null,
        estimated_hours: estimatedHoursValue,
        deadline: createDeadline || null,
        required_skills: createSkills.map((item) => ({
          skill_id: item.skill_id,
          minimum_proficiency: item.minimum_proficiency,
          importance: item.importance,
        })),
      });

      if (result?.task) {
        setTasks((prev) => [result.task, ...prev]);
      }
      setCreateOpen(false);
      setBannerMessage(`Task "${title}" created. You can now run AI Task Allocation.`);
    } catch (err) {
      setCreateError(err?.message || 'Unable to create task.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (task) => {
    setEditError('');
    setEditingTask(task);
    setEditTitle(task?.task_title || '');
    setEditDescription(task?.description || '');
    setEditPriority((task?.priority || 'medium').toLowerCase());
    setEditDifficulty((task?.difficulty || 'medium').toLowerCase());
    setEditHours(
      task?.estimated_hours !== null && task?.estimated_hours !== undefined
        ? String(task.estimated_hours)
        : '',
    );
    setEditDeadline(toDateInputValue(task?.deadline));
    setEditStatus((task?.task_status || 'pending').toLowerCase());
    setEditSkills(
      (task?.required_skills || []).map((requiredSkill) => ({
        skill_id: String(requiredSkill.skill_id),
        skill_name: requiredSkill.skill_name || 'Skill',
        minimum_proficiency: requiredSkill.minimum_proficiency || 'intermediate',
        importance: requiredSkill.importance || 'important',
      })),
    );
    setEditPendingSkillId('');
    setEditPendingProficiency('intermediate');
    setEditPendingImportance('important');
  };

  const handleAddEditRequiredSkill = (skill) => {
    if (!skill || editSkills.some((item) => item.skill_id === skill.skill_id)) return;
    setEditSkills((prev) => [
      ...prev,
      {
        skill_id: skill.skill_id,
        skill_name: skill.skill_name,
        minimum_proficiency: editPendingProficiency,
        importance: editPendingImportance,
      },
    ]);
    setEditPendingSkillId('');
  };

  const handleRemoveEditRequiredSkill = (skillId) => {
    setEditSkills((prev) => prev.filter((item) => item.skill_id !== skillId));
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingTask) return;
    setEditError('');

    const title = editTitle.trim();
    if (!title) {
      setEditError('Task title is required.');
      return;
    }

    let estimatedHoursValue = null;
    if (editHours.trim() !== '') {
      const parsed = Number(editHours);
      if (Number.isNaN(parsed) || parsed <= 0) {
        setEditError('Estimated hours must be greater than 0.');
        return;
      }
      estimatedHoursValue = parsed;
    }

    setSavingEdit(true);
    try {
      const result = await updateManagerTask(editingTask.task_id, {
        task_title: title,
        description: editDescription.trim() || null,
        priority: editPriority,
        difficulty: editDifficulty || null,
        estimated_hours: estimatedHoursValue,
        deadline: editDeadline || null,
        task_status: editStatus,
        required_skills: editSkills.map((item) => ({
          skill_id: item.skill_id,
          minimum_proficiency: item.minimum_proficiency,
          importance: item.importance,
        })),
      });

      if (result?.task) {
        setTasks((prev) =>
          prev.map((item) =>
            item.task_id === editingTask.task_id ? result.task : item,
          ),
        );
      }
      setEditingTask(null);
      setBannerMessage(`Updated "${title}".`);
    } catch (err) {
      setEditError(err?.message || 'Unable to update task.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Task Management"
        subtitle="Create tasks, configure required skills, launch AI Task Allocation, and monitor employee progress."
        badge={
          !loading && !error
            ? `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`
            : undefined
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
              Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Create Task
            </Button>
          </div>
        }
      />

      {bannerMessage ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-3 text-sm text-[var(--status-success-text)]"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {bannerMessage}
          </span>
          <button
            type="button"
            onClick={() => setBannerMessage('')}
            className="rounded-full p-1 hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Summary KPI Row */}
      {!loading && !error && tasks.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              Pending Allocation
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--color-text)]">
              {summaryCounts.pending}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              Assigned / In Progress
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--color-primary)]">
              {summaryCounts.active}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              Completed
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--status-success-text)]">
              {summaryCounts.completed}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              Overdue Progress
            </p>
            <p className="mt-1 text-2xl font-bold text-[var(--status-error-text)]">
              {summaryCounts.overdue}
            </p>
          </div>
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Loading manager tasks and allocation progress..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Could not load tasks"
          message={error}
          onRetry={handleRefresh}
        />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No tasks created yet"
          description="Create your first task and let SkillBridge AI recommend the best-fit employees from your team."
          action={
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Create First Task
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks by title, description, or assignee..."
              ariaLabel="Search tasks"
              className="w-full sm:max-w-sm"
            />
            <div className="flex flex-wrap items-center gap-2">
              <FilterDropdown
                label="Status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={STATUS_FILTER_OPTIONS}
              />
              {(searchQuery.trim() || statusFilter !== 'all') && (
                <Button
                  variant="tertiary"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                  }}
                >
                  Reset
                </Button>
              )}
            </div>
          </div>

          {filteredTasks.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No matching tasks"
              description="Try clearing your search or status filter."
            />
          ) : (
            <div className="space-y-4">
              {filteredTasks.map((task) => {
                const allocations = Array.isArray(task.allocations) ? task.allocations : [];
                const canAllocate =
                  task.task_status !== 'completed' && task.task_status !== 'cancelled';

                return (
                  <article
                    key={task.task_id}
                    className="rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold text-[var(--color-text)]">
                            {task.task_title}
                          </h2>
                          {task.priority ? (
                            <PriorityBadge priority={formatLabel(task.priority)} />
                          ) : null}
                          {task.task_status ? (
                            <StatusBadge status={formatLabel(task.task_status)} />
                          ) : null}
                        </div>

                        {task.description ? (
                          <p className="text-sm leading-relaxed text-[var(--color-text-secondary)]">
                            {task.description}
                          </p>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-[var(--color-text-secondary)]">
                          <span>
                            Difficulty:{' '}
                            <strong className="font-semibold text-[var(--color-text)]">
                              {formatLabel(task.difficulty)}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-[var(--color-muted)]" />
                            {task.estimated_hours !== null && task.estimated_hours !== undefined
                              ? `${task.estimated_hours} hrs`
                              : 'No hours set'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="h-3.5 w-3.5 text-[var(--color-muted)]" />
                            {formatDate(task.deadline)}
                          </span>
                        </div>

                        {task.required_skills?.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] font-semibold text-[var(--color-muted)]">
                              Required Skills:
                            </span>
                            {task.required_skills.map((req) => (
                              <span
                                key={req.id}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-text)]"
                              >
                                {req.skill_name || 'Skill'}
                                <span className="text-[var(--color-muted)]">
                                  ({formatLabel(req.minimum_proficiency)} ·{' '}
                                  {formatLabel(req.importance)})
                                </span>
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openEditModal(task)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        {canAllocate ? (
                          <Link
                            to={`/manager/ai-allocation?taskId=${encodeURIComponent(task.task_id)}`}
                            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--color-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)]"
                          >
                            <Sparkles className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                            AI Task Allocation
                          </Link>
                        ) : null}
                      </div>
                    </div>

                    {/* Allocation & Employee Progress Monitoring */}
                    <div className="mt-4 border-t border-[var(--color-border)] pt-4">
                      {allocations.length === 0 ? (
                        <p className="text-xs text-[var(--color-muted)]">
                          No employee allocated yet. Use{' '}
                          <span className="font-semibold text-[var(--color-primary)]">
                            AI Task Allocation
                          </span>{' '}
                          to review ranked candidates and approve an assignment.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                            Allocations &amp; Employee Progress
                          </p>
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            {allocations.map((alloc) => {
                              const pct = alloc.progress?.progress_percentage ?? 0;
                              const progStatus = alloc.progress?.status || 'pending';
                              const isOverdue = progStatus === 'overdue';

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
                                      {alloc.progress?.updated_at
                                        ? `Last updated ${formatDate(alloc.progress.updated_at)}`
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
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Create Task Modal */}
      {createOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-task-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h3
                id="create-task-title"
                className="text-lg font-bold text-[var(--color-text)]"
              >
                Create New Task
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-full p-1.5 text-[var(--color-muted)] hover:bg-[var(--bg-subtle)]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError ? (
              <div
                role="alert"
                className="mt-4 rounded-2xl border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-4 py-3 text-xs text-[var(--status-error-text)]"
              >
                {createError}
              </div>
            ) : null}

            <form onSubmit={handleCreateTask} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="create-task-title-input"
                  className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                >
                  Task Title *
                </label>
                <input
                  id="create-task-title-input"
                  type="text"
                  required
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  placeholder="e.g., Implement OAuth2 Token Refresh"
                  className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="create-task-desc-input"
                  className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                >
                  Description
                </label>
                <textarea
                  id="create-task-desc-input"
                  rows={3}
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  placeholder="Describe the scope, deliverables, and technical expectations..."
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="create-task-priority"
                    className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    Priority
                  </label>
                  <select
                    id="create-task-priority"
                    value={createPriority}
                    onChange={(e) => setCreatePriority(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                  >
                    {PRIORITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="create-task-difficulty"
                    className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    Difficulty
                  </label>
                  <select
                    id="create-task-difficulty"
                    value={createDifficulty}
                    onChange={(e) => setCreateDifficulty(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                  >
                    {DIFFICULTY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="create-task-hours"
                    className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    Estimated Hours
                  </label>
                  <input
                    id="create-task-hours"
                    type="number"
                    min="0.5"
                    step="0.5"
                    placeholder="e.g., 12"
                    value={createHours}
                    onChange={(e) => setCreateHours(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="create-task-deadline"
                    className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    Deadline
                  </label>
                  <input
                    id="create-task-deadline"
                    type="date"
                    value={createDeadline}
                    onChange={(e) => setCreateDeadline(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Required Skills Builder */}
              <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
                <p className="text-xs font-semibold text-[var(--color-text)]">
                  Required Skills (for AI Recommendation Matching)
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                  Add skills from the catalog so the AI agent can evaluate verified employee matches.
                </p>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <SkillCatalogPicker
                        label="Required skill"
                        options={remainingCatalogSkills}
                        value={effectiveSkillId}
                        onChange={setPendingSkillId}
                        disabled={creating}
                        onCreated={(skill) => {
                          setAvailableSkills((items) => items.some((item) => item.skill_id === skill.skill_id)
                            ? items : [...items, skill]);
                          if (createSkills.some((item) => item.skill_id === skill.skill_id)) {
                            return `${skill.skill_name} is already required.`;
                          }
                          handleAddRequiredSkillRow(skill);
                          return `${skill.skill_name} added to required skills.`;
                        }}
                      />
                    </div>
                    <select
                      aria-label="Minimum proficiency"
                      value={pendingProficiency}
                      onChange={(e) => setPendingProficiency(e.target.value)}
                      className="h-9 rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--color-text)] sm:col-span-3"
                    >
                      {PROFICIENCY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Importance"
                      value={pendingImportance}
                      onChange={(e) => setPendingImportance(e.target.value)}
                      className="h-9 rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--color-text)] sm:col-span-2"
                    >
                      {IMPORTANCE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleAddRequiredSkillRow(remainingCatalogSkills.find((item) => item.skill_id === effectiveSkillId))}
                      disabled={!effectiveSkillId}
                      className="sm:col-span-2"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>


                {createSkills.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {createSkills.map((req) => (
                      <span
                        key={req.skill_id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text)]"
                      >
                        {req.skill_name}
                        <select
                          aria-label={`Minimum proficiency for ${req.skill_name}`}
                          value={req.minimum_proficiency}
                          onChange={(e) =>
                            setCreateSkills((prev) =>
                              prev.map((item) =>
                                item.skill_id === req.skill_id
                                  ? { ...item, minimum_proficiency: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="h-7 rounded-lg border border-[var(--color-border)] bg-[var(--bg-canvas)] px-1.5 text-[11px] text-[var(--color-text)]"
                        >
                          {PROFICIENCY_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`Importance for ${req.skill_name}`}
                          value={req.importance}
                          onChange={(e) =>
                            setCreateSkills((prev) =>
                              prev.map((item) =>
                                item.skill_id === req.skill_id
                                  ? { ...item, importance: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="h-7 rounded-lg border border-[var(--color-border)] bg-[var(--bg-canvas)] px-1.5 text-[11px] text-[var(--color-text)]"
                        >
                          {IMPORTANCE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveRequiredSkillRow(req.skill_id)}
                          className="rounded-full p-0.5 text-[var(--color-muted)] hover:text-[var(--status-error-text)]"
                          aria-label={`Remove ${req.skill_name}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setCreateOpen(false)}
                  disabled={creating}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={creating}>
                  {creating ? 'Creating...' : 'Create Task'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Edit Task Modal */}
      {editingTask ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-task-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h3
                id="edit-task-title"
                className="text-lg font-bold text-[var(--color-text)]"
              >
                Edit Task
              </h3>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="rounded-full p-1.5 text-[var(--color-muted)] hover:bg-[var(--bg-subtle)]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {editError ? (
              <div
                role="alert"
                className="mt-4 rounded-2xl border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-4 py-3 text-xs text-[var(--status-error-text)]"
              >
                {editError}
              </div>
            ) : null}

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="edit-task-title-input"
                  className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                >
                  Task Title *
                </label>
                <input
                  id="edit-task-title-input"
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-task-desc-input"
                  className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                >
                  Description
                </label>
                <textarea
                  id="edit-task-desc-input"
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-task-status"
                    className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    Task Status
                  </label>
                  <select
                    id="edit-task-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                  >
                    {TASK_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-task-priority"
                    className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    Priority
                  </label>
                  <select
                    id="edit-task-priority"
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                  >
                    {PRIORITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-task-difficulty"
                    className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    Difficulty
                  </label>
                  <select
                    id="edit-task-difficulty"
                    value={editDifficulty}
                    onChange={(e) => setEditDifficulty(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                  >
                    {DIFFICULTY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="edit-task-hours"
                    className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    Estimated Hours
                  </label>
                  <input
                    id="edit-task-hours"
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={editHours}
                    onChange={(e) => setEditHours(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-task-deadline"
                    className="mb-1 block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    Deadline
                  </label>
                  <input
                    id="edit-task-deadline"
                    type="date"
                    value={editDeadline}
                    onChange={(e) => setEditDeadline(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
                <p className="text-xs font-semibold text-[var(--color-text)]">
                  Required Skills
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                  Add or remove skills required for this task.
                </p>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <SkillCatalogPicker
                        label="Edit required skill"
                        options={remainingEditCatalogSkills}
                        value={effectiveEditSkillId}
                        onChange={setEditPendingSkillId}
                        disabled={savingEdit}
                        onCreated={(skill) => {
                          setAvailableSkills((items) => items.some((item) => item.skill_id === skill.skill_id)
                            ? items : [...items, skill]);
                          if (editSkills.some((item) => item.skill_id === skill.skill_id)) {
                            return `${skill.skill_name} is already required.`;
                          }
                          handleAddEditRequiredSkill(skill);
                          return `${skill.skill_name} added to required skills.`;
                        }}
                      />
                    </div>
                    <select
                      aria-label="Edit minimum proficiency"
                      value={editPendingProficiency}
                      onChange={(e) => setEditPendingProficiency(e.target.value)}
                      className="h-9 rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--color-text)] sm:col-span-3"
                    >
                      {PROFICIENCY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Edit importance"
                      value={editPendingImportance}
                      onChange={(e) => setEditPendingImportance(e.target.value)}
                      className="h-9 rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--color-text)] sm:col-span-2"
                    >
                      {IMPORTANCE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleAddEditRequiredSkill(remainingEditCatalogSkills.find((item) => item.skill_id === effectiveEditSkillId))}
                      disabled={!effectiveEditSkillId}
                      className="sm:col-span-2"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </Button>
                  </div>


                {editSkills.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {editSkills.map((requiredSkill) => (
                      <span
                        key={requiredSkill.skill_id}
                        className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--color-text)]"
                      >
                        {requiredSkill.skill_name}
                        <select
                          aria-label={`Minimum proficiency for ${requiredSkill.skill_name}`}
                          value={requiredSkill.minimum_proficiency}
                          onChange={(e) =>
                            setEditSkills((prev) =>
                              prev.map((item) =>
                                item.skill_id === requiredSkill.skill_id
                                  ? { ...item, minimum_proficiency: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="h-7 rounded-lg border border-[var(--color-border)] bg-[var(--bg-canvas)] px-1.5 text-[11px] text-[var(--color-text)]"
                        >
                          {PROFICIENCY_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`Importance for ${requiredSkill.skill_name}`}
                          value={requiredSkill.importance}
                          onChange={(e) =>
                            setEditSkills((prev) =>
                              prev.map((item) =>
                                item.skill_id === requiredSkill.skill_id
                                  ? { ...item, importance: e.target.value }
                                  : item,
                              ),
                            )
                          }
                          className="h-7 rounded-lg border border-[var(--color-border)] bg-[var(--bg-canvas)] px-1.5 text-[11px] text-[var(--color-text)]"
                        >
                          {IMPORTANCE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemoveEditRequiredSkill(requiredSkill.skill_id)}
                          className="rounded-full p-0.5 text-[var(--color-muted)] hover:text-[var(--status-error-text)]"
                          aria-label={`Remove ${requiredSkill.skill_name}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setEditingTask(null)}
                  disabled={savingEdit}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
