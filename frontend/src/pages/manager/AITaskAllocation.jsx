import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Info,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { PageHeader } from '../../components/common/PageHeader';
import { Button } from '../../components/ui/Button';
import { PriorityBadge } from '../../components/ui/PriorityBadge';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  allocateTaskToEmployee,
  getAgentRecommendations,
  getManagerTasks,
} from '../../services/recommendationsService';

const PLACEHOLDER_NAMES = new Set([
  '',
  'string',
  'null',
  'none',
  'n/a',
  'na',
  'undefined',
  'unknown',
  'unnamed',
  'test',
]);

const FIT_STATUS_CONFIG = {
  strong_fit: {
    label: 'Strong Fit',
    badgeClass:
      'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
    barClass: 'bg-[var(--color-primary)]',
  },
  good_fit: {
    label: 'Good Fit',
    badgeClass:
      'bg-[var(--color-accent-soft)] text-[var(--color-primary)] border-[var(--status-info-border)]',
    barClass: 'bg-[#4E7A38]',
  },
  partial_fit: {
    label: 'Partial Fit',
    badgeClass:
      'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
    barClass: 'bg-[#CA8A04]',
  },
  ineligible: {
    label: 'Ineligible',
    badgeClass:
      'bg-[var(--status-error-bg)] text-[var(--status-error-text)] border-[var(--status-error-border)]',
    barClass: 'bg-[#B91C1C]',
  },
};

const AVAILABILITY_STYLES = {
  available:
    'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
  busy:
    'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
  unavailable:
    'bg-[var(--status-error-bg)] text-[var(--status-error-text)] border-[var(--status-error-border)]',
};

function formatLabel(value, fallback = 'Not specified') {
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

function formatHours(value, suffix = 'h') {
  if (value === null || value === undefined || value === '') return 'Not specified';
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  return `${Number.isInteger(num) ? num : num.toFixed(1)}${suffix}`;
}

function isPlaceholderName(name) {
  if (name === null || name === undefined) return true;
  return PLACEHOLDER_NAMES.has(String(name).trim().toLowerCase());
}

function getCandidateDisplayName(candidate) {
  if (isPlaceholderName(candidate?.name)) {
    return {
      label: `Candidate #${candidate?.rank ?? '?'}`,
      isPlaceholder: true,
    };
  }
  return {
    label: String(candidate.name).trim(),
    isPlaceholder: false,
  };
}

function ScoreMetricBar({ label, score, maxScore }) {
  const safeScore = Number(score ?? 0);
  const safeMax = Number(maxScore ?? 0);
  const pct = safeMax > 0 ? Math.max(0, Math.min(100, (safeScore / safeMax) * 100)) : 0;

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--color-text-secondary)]">{label}</span>
        <span className="font-bold text-[var(--color-text)]">
          {safeScore.toFixed(1)} / {safeMax.toFixed(0)}
        </span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-border)]">
        <div
          className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function SkillGroup({ title, items, tone }) {
  const toneClasses = {
    matched: {
      chip: 'border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]',
      icon: CheckCircle2,
    },
    below: {
      chip: 'border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]',
      icon: AlertTriangle,
    },
    missing: {
      chip: 'border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-text)]',
      icon: XCircle,
    },
  }[tone];

  const Icon = toneClasses.icon;

  return (
    <div>
      <p className="text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
        {title} ({items.length})
      </p>
      {items.length === 0 ? (
        <p className="mt-1.5 text-xs text-[var(--color-muted)]">None</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {items.map((skill) => {
            const name = skill.skill_name || skill.skill_id;
            const details = [];
            if (skill.employee_proficiency) {
              details.push(`Has: ${formatLabel(skill.employee_proficiency)}`);
            }
            if (skill.minimum_proficiency) {
              details.push(`Min: ${formatLabel(skill.minimum_proficiency)}`);
            }
            if (skill.importance) {
              details.push(formatLabel(skill.importance));
            }
            if (
              skill.years_of_experience !== null &&
              skill.years_of_experience !== undefined
            ) {
              details.push(`${skill.years_of_experience}y exp`);
            }

            return (
              <li
                key={`${skill.skill_id}-${skill.status}`}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium ${toneClasses.chip}`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-semibold">{name}</span>
                {details.length > 0 && (
                  <span className="opacity-85">({details.join(' · ')})</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function CandidateCard({
  candidate,
  llmUsed,
  hasTaskRequirements = true,
  onRequestAllocate,
  isAllocatedToCandidate = false,
  taskClosed = false,
  allocating = false,
}) {
  const isUnavailable =
    String(candidate.availability_status || '').trim().toLowerCase() === 'unavailable';
  const isIneligible = candidate.fit_status === 'ineligible' || isUnavailable;
  const fitConfig = FIT_STATUS_CONFIG[candidate.fit_status] || FIT_STATUS_CONFIG.partial_fit;
  const { label: displayName, isPlaceholder } = getCandidateDisplayName(candidate);

  const availKey = String(candidate.availability_status || '').trim().toLowerCase();
  const availClass =
    AVAILABILITY_STYLES[availKey] ||
    'bg-[var(--bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)]';

  const breakdown = candidate.score_breakdown || {};
  const workload = candidate.workload_summary || {};
  const workloadIncomplete =
    workload.workload_data_complete === false || (workload.hidden_task_count ?? 0) > 0;

  return (
    <article
      aria-label={`Rank ${candidate.rank}: ${displayName}`}
      className={`rounded-2xl border p-5 shadow-[var(--shadow-card)] transition-colors duration-150 sm:p-6 ${
        isIneligible
          ? 'border-[var(--status-error-border)] bg-[#FCF9F9]'
          : 'border-[var(--color-border)] bg-[var(--bg-surface)] hover:border-[var(--color-border-strong)]'
      }`}
    >
      {/* Top Row: Rank, Identity, Fit & Total Score */}
      <div className="flex flex-col gap-4 border-b border-[var(--color-border)] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
              isIneligible
                ? 'border border-[var(--status-error-border)] bg-[var(--status-error-bg)] text-[var(--status-error-text)]'
                : candidate.rank === 1
                  ? 'bg-[var(--color-accent)] text-[var(--color-primary)]'
                  : 'bg-[var(--color-accent-soft)] text-[var(--color-primary)]'
            }`}
          >
            #{candidate.rank}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold tracking-tight text-[var(--color-text)]">
                {displayName}
              </h3>
              {isPlaceholder && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-warning-text)]">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  Profile name unavailable
                </span>
              )}
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${fitConfig.badgeClass}`}
              >
                {fitConfig.label}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${availClass}`}
              >
                Availability: {formatLabel(candidate.availability_status)}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-[var(--color-muted)]" aria-hidden="true" />
                {candidate.department || 'Department not specified'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5 text-[var(--color-muted)]" aria-hidden="true" />
                {candidate.job_role || 'Job role not specified'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-4 sm:flex-col sm:items-end sm:gap-1">
          <div className="text-left sm:text-right">
            <p className="text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
              Total Score
            </p>
            <p className="text-2xl font-bold tracking-tight text-[var(--color-text)]">
              {Number(candidate.total_score ?? 0).toFixed(1)}
              <span className="text-sm font-semibold text-[var(--color-muted)]"> / 100</span>
            </p>
          </div>

          {isIneligible ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3 py-1 text-xs font-semibold text-[var(--status-error-text)]">
              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
              Not Eligible for Assignment
            </span>
          ) : isAllocatedToCandidate ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-1 text-xs font-semibold text-[var(--status-success-text)]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Task Allocated
            </span>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={() => onRequestAllocate?.(candidate)}
              disabled={taskClosed || allocating}
            >
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{taskClosed ? 'Task Closed' : 'Approve & Allocate'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Deterministic Score Breakdown */}
      <div className="mt-4">
        <p className="mb-2 text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
          Score Breakdown
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ScoreMetricBar
            label="Skill Score"
            score={breakdown.skill_score}
            maxScore={breakdown.max_skill_score}
          />
          <ScoreMetricBar
            label="Availability Score"
            score={breakdown.availability_score}
            maxScore={breakdown.max_availability_score}
          />
          <ScoreMetricBar
            label="Workload Score"
            score={breakdown.workload_score}
            maxScore={breakdown.max_workload_score}
          />
        </div>
      </div>

      {/* Skills & Workload Grid */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4 lg:col-span-7">
          {!hasTaskRequirements && (
            <div
              role="note"
              className="flex items-start gap-2 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning-text)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="font-medium">
                No required skills defined for this task. Skill suitability cannot be evaluated.
              </p>
            </div>
          )}
          <SkillGroup
            title="Matched Skills"
            items={candidate.matched_skills || []}
            tone="matched"
          />
          <SkillGroup
            title="Below-Minimum Skills"
            items={candidate.below_minimum_skills || []}
            tone="below"
          />
          <SkillGroup
            title="Missing Skills"
            items={candidate.missing_skills || []}
            tone="missing"
          />
          {candidate.unverified_skills?.length > 0 && (
            <SkillGroup
              title="Unverified Skills"
              items={candidate.unverified_skills}
              tone="below"
            />
          )}
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4 lg:col-span-5">
          <div>
            <p className="text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
              Workload Summary
            </p>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--color-text-secondary)]">Active Allocations</dt>
                <dd className="font-bold text-[var(--color-text)]">
                  {workload.active_allocation_count ?? 0}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--color-text-secondary)]">
                  Visible Task-Estimated Hours
                </dt>
                <dd className="font-bold text-[var(--color-text)]">
                  {formatHours(workload.visible_estimated_hours_total, 'h total')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--color-text-secondary)]">Weekly Capacity Baseline</dt>
                <dd className="font-bold text-[var(--color-text)]">
                  {formatHours(workload.weekly_capacity_hours, 'h / week')}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--color-text-secondary)]">Hidden Tasks (RLS)</dt>
                <dd className="font-bold text-[var(--color-text)]">
                  {workload.hidden_task_count ?? 0}
                </dd>
              </div>
            </dl>
          </div>

          {workloadIncomplete && (
            <div
              role="note"
              className="mt-3 flex items-start gap-2 rounded-xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning-text)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Incomplete Workload Visibility</p>
                <p className="mt-0.5 leading-relaxed">
                  {(workload.hidden_task_count ?? 0) > 0
                    ? `${workload.hidden_task_count} active allocation task(s) are hidden under permissions; visible task-estimated hours do not represent weekly scheduled hours or full load.`
                    : 'Workload data is incomplete; visible task-estimated hours may not reflect full capacity load.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Explanation & Limitations */}
      <div className="mt-5 space-y-3">
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-subtle)]/65 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--color-primary)] uppercase">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{llmUsed ? 'AI-Generated Explanation' : 'Deterministic Explanation'}</span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-text)]">
            {candidate.explanation || 'No explanation provided.'}
          </p>
        </div>

        {(candidate.limitations || []).length > 0 && (
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
            <p className="text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
              Limitations &amp; Caveats
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs leading-relaxed text-[var(--color-text-secondary)]">
              {candidate.limitations.map((item, idx) => (
                <li key={`${candidate.employee_id}-lim-${idx}`}>{item}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}

/**
 * Manager AI Task Allocation review workspace powered by FastAPI + LangGraph + Gemini.
 * Strictly read-only: ranks and explains candidates without auto-assigning tasks.
 */
export function AITaskAllocation() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTaskParam = searchParams.get('taskId') || '';

  const [tasks, setTasks] = useState([]);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [tasksError, setTasksError] = useState('');
  const [tasksReloadKey, setTasksReloadKey] = useState(0);

  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [urlTaskNotFound, setUrlTaskNotFound] = useState(false);

  const [recommendationResult, setRecommendationResult] = useState(null);
  const [recLoading, setRecLoading] = useState(false);
  const [recError, setRecError] = useState('');

  const [pendingCandidate, setPendingCandidate] = useState(null);
  const [allocating, setAllocating] = useState(false);
  const [allocationError, setAllocationError] = useState('');
  const [allocationSuccess, setAllocationSuccess] = useState(null);

  const recAbortRef = useRef(null);
  const recInFlightRef = useRef(false);

  // Load real manager-owned tasks
  useEffect(() => {
    const controller = new AbortController();

    getManagerTasks(controller.signal)
      .then((data) => {
        const fetchedTasks = Array.isArray(data?.tasks) ? data.tasks : [];
        setTasks(fetchedTasks);

        if (initialTaskParam) {
          const matchedTask = fetchedTasks.find(
            (t) => String(t.task_id) === String(initialTaskParam)
          );
          if (matchedTask) {
            setSelectedTaskId(String(initialTaskParam));
            setUrlTaskNotFound(false);
          } else {
            setSelectedTaskId('');
            setUrlTaskNotFound(true);
          }
        } else {
          setUrlTaskNotFound(false);
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setTasksError(err?.message || 'Unable to load manager tasks.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setTasksLoading(false);
        }
      });

    return () => controller.abort();
  }, [tasksReloadKey, initialTaskParam]);

  const handleRefreshTasks = useCallback(() => {
    setTasksLoading(true);
    setTasksError('');
    setTasksReloadKey((prev) => prev + 1);
  }, []);

  // Cancel in-flight recommendation request on unmount
  useEffect(() => {
    return () => {
      recAbortRef.current?.abort();
    };
  }, []);

  const selectedTask = useMemo(
    () => tasks.find((t) => String(t.task_id) === String(selectedTaskId)) || null,
    [tasks, selectedTaskId]
  );

  const handleTaskChange = useCallback(
    (event) => {
      const nextId = event.target.value;
      if (recAbortRef.current) {
        recAbortRef.current.abort();
        recAbortRef.current = null;
      }
      recInFlightRef.current = false;
      setRecLoading(false);
      setRecError('');
      setRecommendationResult(null);
      setPendingCandidate(null);
      setAllocationError('');
      setAllocationSuccess(null);
      setUrlTaskNotFound(false);
      setSelectedTaskId(nextId);

      if (nextId) {
        setSearchParams({ taskId: nextId }, { replace: true });
      } else {
        setSearchParams({}, { replace: true });
      }
    },
    [setSearchParams]
  );

  const handleGenerateRecommendations = useCallback(async () => {
    if (!selectedTaskId || recInFlightRef.current) return;

    recAbortRef.current?.abort();
    const controller = new AbortController();
    recAbortRef.current = controller;
    recInFlightRef.current = true;

    setRecLoading(true);
    setRecError('');
    setAllocationError('');
    setAllocationSuccess(null);

    try {
      const data = await getAgentRecommendations(selectedTaskId, controller.signal);
      if (!controller.signal.aborted) {
        setRecommendationResult(data);
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setRecError(
        err?.message || 'Unable to generate AI task recommendations for this task.'
      );
    } finally {
      if (recAbortRef.current === controller) {
        recAbortRef.current = null;
      }
      recInFlightRef.current = false;
      if (!controller.signal.aborted) {
        setRecLoading(false);
      }
    }
  }, [selectedTaskId]);

  const recommendations = useMemo(
    () => recommendationResult?.recommendations || [],
    [recommendationResult]
  );
  const dataQualityWarnings = recommendationResult?.data_quality_warnings || [];
  const eligibleCount = useMemo(
    () => recommendations.filter((c) => c.fit_status !== 'ineligible').length,
    [recommendations]
  );

  const selectedTaskClosed = useMemo(() => {
    const status = String(selectedTask?.task_status || '').trim().toLowerCase();
    return status === 'completed' || status === 'cancelled';
  }, [selectedTask]);

  const handleConfirmAllocate = useCallback(async () => {
    if (!selectedTaskId || !pendingCandidate || allocating) return;
    setAllocating(true);
    setAllocationError('');

    try {
      const result = await allocateTaskToEmployee(
        selectedTaskId,
        pendingCandidate.employee_id
      );
      const { label: candidateName } = getCandidateDisplayName(pendingCandidate);
      setAllocationSuccess({
        ...result,
        candidateName,
      });
      setPendingCandidate(null);
      if (result?.task_status) {
        setTasks((prev) =>
          prev.map((t) =>
            String(t.task_id) === String(selectedTaskId)
              ? { ...t, task_status: result.task_status }
              : t
          )
        );
      }
    } catch (err) {
      setAllocationError(
        err?.message || 'Unable to allocate task to the selected employee.'
      );
      setPendingCandidate(null);
    } finally {
      setAllocating(false);
    }
  }, [selectedTaskId, pendingCandidate, allocating]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Task Allocation"
        subtitle="Select a task you manage to run read-only SkillBridge AI candidate ranking and explanations for manager review."
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-info-border)] bg-[var(--color-accent-soft)] px-3 py-0.5 text-xs font-semibold text-[var(--color-primary)]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Advisory Recommendations
          </span>
        }
        actions={
          <Link
            to="/manager/dashboard"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--color-text)] transition-colors duration-150 hover:bg-[var(--bg-subtle)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[var(--color-muted)]" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
        }
      />

      {/* Task Selection Panel */}
      <section
        aria-label="Task selection"
        className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold tracking-tight text-[var(--color-text)]">
              1. Select a Manager Task
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-muted)]">
              Only tasks created under your manager account are listed below.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefreshTasks}
            disabled={tasksLoading || recLoading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${tasksLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh Tasks</span>
          </Button>
        </div>

        {tasksLoading ? (
          <div className="mt-4">
            <LoadingState label="Loading your tasks..." rows={2} />
          </div>
        ) : tasksError ? (
          <div className="mt-4">
            <ErrorState
              title="Could not load manager tasks"
              message={tasksError}
              onRetry={handleRefreshTasks}
            />
          </div>
        ) : tasks.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={ClipboardList}
              title="No manager tasks found"
              description="No tasks created under your manager account were returned. Create tasks first to generate candidate recommendations."
            />
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {urlTaskNotFound && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-xs text-[var(--status-warning-text)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-bold">Requested task not found</p>
                  <p className="mt-0.5">
                    Task ID &ldquo;{initialTaskParam}&rdquo; was not found under your manager account. Please select a valid task from the list below.
                  </p>
                </div>
              </div>
            )}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="manager-task-selector"
                  className="mb-1.5 block text-xs font-semibold text-[var(--color-text-secondary)]"
                >
                  Task to Evaluate
                </label>
                <select
                  id="manager-task-selector"
                  value={selectedTaskId}
                  onChange={handleTaskChange}
                  className="h-11 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 text-sm font-medium text-[var(--color-text)] transition-colors duration-150 focus:border-[var(--color-primary)] focus:bg-[var(--bg-surface)] focus:outline-none"
                >
                  <option value="">-- Select a task --</option>
                  {tasks.map((task) => (
                    <option key={task.task_id} value={task.task_id}>
                      {task.task_title} ({formatLabel(task.task_status, 'Unknown status')} ·{' '}
                      {formatLabel(task.priority, 'No priority')} priority)
                    </option>
                  ))}
                </select>
              </div>

              <Button
                variant="primary"
                size="lg"
                onClick={handleGenerateRecommendations}
                disabled={!selectedTaskId || recLoading}
                className="shrink-0"
              >
                {recLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
                )}
                <span>{recLoading ? 'Analyzing Team...' : 'AI Recommendations'}</span>
              </Button>
            </div>

            {selectedTask && (
              <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold tracking-wider text-[var(--color-muted)] uppercase">
                      Selected Task Details
                    </p>
                    <h3 className="mt-0.5 text-base font-bold text-[var(--color-text)]">
                      {selectedTask.task_title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedTask.priority && (
                      <PriorityBadge priority={formatLabel(selectedTask.priority)} />
                    )}
                    {selectedTask.task_status && (
                      <StatusBadge status={formatLabel(selectedTask.task_status)} />
                    )}
                  </div>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--color-border)] pt-3 text-xs sm:grid-cols-4">
                  <div>
                    <dt className="text-[var(--color-muted)]">Difficulty</dt>
                    <dd className="mt-0.5 font-semibold text-[var(--color-text)]">
                      {formatLabel(selectedTask.difficulty)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--color-muted)]">Estimated Hours</dt>
                    <dd className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[var(--color-text)]">
                      <Clock className="h-3.5 w-3.5 text-[var(--color-muted)]" aria-hidden="true" />
                      {formatHours(selectedTask.estimated_hours)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--color-muted)]">Deadline</dt>
                    <dd className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[var(--color-text)]">
                      <CalendarClock
                        className="h-3.5 w-3.5 text-[var(--color-muted)]"
                        aria-hidden="true"
                      />
                      {formatDate(selectedTask.deadline)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--color-muted)]">Status</dt>
                    <dd className="mt-0.5 font-semibold text-[var(--color-text)]">
                      {formatLabel(selectedTask.task_status)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Recommendation Generation Loading / Error */}
      {recLoading && (
        <LoadingState
          label="Running SkillBridge AI agent: evaluating team skills, availability, workload, and explanations..."
          rows={4}
        />
      )}

      {!recLoading && recError && (
        <ErrorState
          title="Unable to generate recommendations"
          message={recError}
          onRetry={selectedTaskId ? handleGenerateRecommendations : undefined}
        />
      )}

      {/* Prompt to run when task is selected but not yet analyzed */}
      {!recLoading && !recError && selectedTaskId && !recommendationResult && (
        <EmptyState
          icon={Sparkles}
          title="Ready to evaluate your team"
          description='Click "AI Recommendations" to generate read-only ranked candidate scores, skill match breakdowns, workload visibility, and explanations.'
        />
      )}

      {/* Recommendation Results */}
      {!recLoading && recommendationResult && (
        <div className="animate-fade-subtle space-y-6">
          {/* Allocation Confirmed Banner */}
          {allocationSuccess && (
            <div
              role="status"
              className="flex flex-col gap-3 rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-5 py-4 text-[var(--status-success-text)] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold">
                    Task Successfully Allocated to {allocationSuccess.candidateName}
                  </p>
                  <p className="mt-0.5 text-xs">
                    Allocation ID: {allocationSuccess.allocation?.allocation_id} &middot;
                    Allocation Status: {formatLabel(allocationSuccess.allocation?.allocation_status)} &middot;
                    Task Status: {formatLabel(allocationSuccess.task_status)}
                  </p>
                </div>
              </div>
              <Link
                to="/manager/tasks"
                className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-[var(--status-success-border)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-accent-soft)] sm:self-center"
              >
                View in Task Management
              </Link>
            </div>
          )}

          {/* Allocation Error Alert */}
          {allocationError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-5 py-4 text-xs text-[var(--status-error-text)]"
            >
              <div className="flex items-start gap-2.5">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold">Task Allocation Failed</p>
                  <p className="mt-0.5">{allocationError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAllocationError('')}
                className="rounded-full p-1 hover:bg-black/5"
                aria-label="Dismiss allocation error"
              >
                <XCircle className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Manager Approval Required Notice */}
          {recommendationResult.requires_manager_approval && !allocationSuccess && (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-2xl border border-[var(--status-info-border)] bg-[var(--color-accent-soft)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <ShieldCheck
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-primary)]"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-bold text-[var(--color-primary)]">
                    Manager Approval Required &middot; Read-Only Recommendations
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                    No employee has been assigned and no allocation record was created. Review
                    skill gaps, workload caveats, and eligibility before deciding manually.
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center self-start rounded-full border border-[var(--status-info-border)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--color-primary)] sm:self-center">
                No Auto-Assignment
              </span>
            </div>
          )}

          {/* LLM Availability / Deterministic Fallback Notice */}
          {recommendationResult.llm_used ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--color-text-secondary)]">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <span>
                  AI-generated narrative explanations active
                  {recommendationResult.llm_model
                    ? ` (${recommendationResult.llm_model})`
                    : ''}
                  . Scores and rankings remain strictly deterministic.
                </span>
              </div>
            </div>
          ) : (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-5 py-4 text-xs text-[var(--status-warning-text)]"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold">
                  AI-Generated Explanations Unavailable &mdash; Showing Deterministic Results
                </p>
                <p className="mt-0.5 leading-relaxed">
                  Deterministic scoring, skill matching, workload evaluation, and candidate rankings
                  are displayed normally.
                </p>
                {recommendationResult.fallback_reason && (
                  <p className="mt-1 font-medium">
                    Reason: {recommendationResult.fallback_reason}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* No Required Skills Warning */}
          {recommendationResult.task?.required_skills_count === 0 && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-5 py-4 text-[var(--status-warning-text)]"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold">
                  No required skills defined for this task. Skill suitability cannot be evaluated.
                </p>
                <p className="mt-0.5 text-xs leading-relaxed">
                  Skill scores remain 0.0 /{' '}
                  {recommendationResult.scoring_weights?.skill_match ?? 65}, and overall rankings
                  reflect only availability and active workload.
                </p>
              </div>
            </div>
          )}

          {/* Data Quality Warnings */}
          {dataQualityWarnings.length > 0 && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-5 py-4 text-[var(--status-warning-text)]"
            >
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h2 className="text-sm font-bold">Data Quality Warnings</h2>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">
                {dataQualityWarnings.map((warning, idx) => (
                  <li key={`dq-warn-${idx}`}>{warning}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Executive Summary */}
          <section
            aria-label="Executive summary"
            className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)] sm:p-6"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold tracking-wider text-[var(--color-primary)] uppercase">
                  Executive Summary
                </p>
                <h2 className="mt-1 text-lg font-bold tracking-tight text-[var(--color-text)]">
                  {recommendationResult.task?.task_title || selectedTask?.task_title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
                  {recommendationResult.executive_summary}
                </p>
              </div>

              <div className="grid shrink-0 grid-cols-3 gap-2.5 sm:min-w-[260px]">
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3 text-center">
                  <p className="text-[11px] font-semibold text-[var(--color-muted)] uppercase">
                    Evaluated
                  </p>
                  <p className="mt-1 text-xl font-bold text-[var(--color-text)]">
                    {recommendations.length}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3 text-center">
                  <p className="text-[11px] font-semibold text-[var(--color-muted)] uppercase">
                    Eligible
                  </p>
                  <p className="mt-1 text-xl font-bold text-[var(--color-primary)]">
                    {eligibleCount}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3 text-center">
                  <p className="text-[11px] font-semibold text-[var(--color-muted)] uppercase">
                    Req. Skills
                  </p>
                  <p className="mt-1 text-xl font-bold text-[var(--color-text)]">
                    {recommendationResult.task?.required_skills_count ?? 0}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Ranked Candidate Cards */}
          <section aria-label="Ranked candidate recommendations" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold tracking-tight text-[var(--color-text)]">
                Ranked Candidates ({recommendations.length})
              </h2>
              {recommendationResult.scoring_weights && (
                <p className="text-xs text-[var(--color-muted)]">
                  Weights: Skill {recommendationResult.scoring_weights.skill_match ?? 0}% &middot;
                  Availability {recommendationResult.scoring_weights.availability ?? 0}% &middot;
                  Workload {recommendationResult.scoring_weights.workload ?? 0}%
                </p>
              )}
            </div>

            {recommendations.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No candidates evaluated"
                description="No employees assigned to your manager profile were found to rank for this task."
              />
            ) : (
              <div className="space-y-4">
                {recommendations.map((candidate) => (
                  <CandidateCard
                    key={candidate.employee_id}
                    candidate={candidate}
                    llmUsed={Boolean(recommendationResult.llm_used)}
                    hasTaskRequirements={(recommendationResult.task?.required_skills_count ?? 0) > 0}
                    onRequestAllocate={(cand) => {
                      setAllocationError('');
                      setPendingCandidate(cand);
                    }}
                    isAllocatedToCandidate={
                      String(allocationSuccess?.allocation?.employee_id || '') ===
                      String(candidate.employee_id)
                    }
                    taskClosed={selectedTaskClosed}
                    allocating={allocating}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      {/* Allocation Approval Confirmation Modal */}
      {pendingCandidate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-allocation-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <h3
              id="confirm-allocation-title"
              className="text-base font-bold text-[var(--color-text)]"
            >
              Confirm Task Allocation
            </h3>
            <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
              Approve assignment of{' '}
              <strong className="font-semibold text-[var(--color-text)]">
                {selectedTask?.task_title || recommendationResult?.task?.task_title}
              </strong>{' '}
              to{' '}
              <strong className="font-semibold text-[var(--color-text)]">
                {getCandidateDisplayName(pendingCandidate).label}
              </strong>
              ?
            </p>
            <div className="mt-3 rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--color-text-secondary)]">
              <p>
                Deterministic Score:{' '}
                <strong className="text-[var(--color-text)]">
                  {Number(pendingCandidate.total_score ?? 0).toFixed(1)} / 100
                </strong>{' '}
                &middot;{' '}
                {(FIT_STATUS_CONFIG[pendingCandidate.fit_status] || FIT_STATUS_CONFIG.partial_fit).label}
              </p>
              <p className="mt-1">
                This will create an active allocation record and update the task status if it is pending.
              </p>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPendingCandidate(null)}
                disabled={allocating}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmAllocate}
                disabled={allocating}
              >
                {allocating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Allocating...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Confirm &amp; Allocate</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
