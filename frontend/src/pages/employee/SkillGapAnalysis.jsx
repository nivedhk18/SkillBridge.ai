import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Target,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { PageHeader } from '../../components/common/PageHeader';
import { Button } from '../../components/ui/Button';
import { PriorityBadge } from '../../components/ui/PriorityBadge';
import { getMySkillGapAnalysis } from '../../services/profileService';

const STATUS_DISPLAY = {
  matched: {
    label: 'Matched',
    badgeClass:
      'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
    icon: CheckCircle2,
  },
  proficiency_gap: {
    label: 'Needs Improvement',
    badgeClass:
      'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
    icon: AlertTriangle,
  },
  missing: {
    label: 'Missing',
    badgeClass:
      'bg-[var(--status-error-bg)] text-[var(--status-error-text)] border-[var(--status-error-border)]',
    icon: XCircle,
  },
};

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

function getActionHint(req) {
  if (req.status === 'matched') {
    return null;
  }
  if (req.status === 'proficiency_gap') {
    return `Improve from ${formatLabel(req.employee_proficiency)} to ${formatLabel(
      req.required_proficiency
    )}.`;
  }
  if (req.awaiting_verification) {
    return `On your profile (${formatLabel(
      req.unverified_proficiency
    )}), waiting for manager verification.`;
  }
  return `Requires ${formatLabel(
    req.required_proficiency
  )} level — request this skill on your profile.`;
}

/**
 * Simple, task-focused Employee Skill Gap Analysis page.
 */
export function SkillGapAnalysis() {
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const loadAnalysis = useCallback(async (signal, epoch) => {
    const data = await getMySkillGapAnalysis(signal);
    if (signal?.aborted || epoch !== requestEpochRef.current) return;
    setAnalysis(data || null);
    setError('');
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await loadAnalysis(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load skill gap analysis.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, [loadAnalysis]);

  const handleRefresh = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await loadAnalysis(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load skill gap analysis.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [loadAnalysis]);

  const tasks = useMemo(() => analysis?.tasks || [], [analysis]);
  const skillGaps = useMemo(() => analysis?.skill_gaps || [], [analysis]);
  const unverifiedSkills = useMemo(() => analysis?.unverified_skills || [], [analysis]);

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Skill Gap Analysis"
        subtitle="See which skills your active tasks need and whether your verified profile meets them."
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
              to="/employee/profile"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--color-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--color-primary-hover)]"
            >
              <span>Request Skill</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        }
      />

      {loading ? (
        <LoadingState label="Checking your task skill requirements..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Unable to load skill gap analysis"
          message={error}
          onRetry={handleRefresh}
        />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={Target}
          title="No active tasks assigned"
          description="Once your manager assigns you a task, you will see its required skills compared with your verified profile here."
          action={
            <Link
              to="/employee/profile"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--color-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--color-primary-hover)]"
            >
              <span>View My Skills</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Plain-English Overall Takeaway */}
          {skillGaps.length === 0 ? (
            <div
              role="status"
              className="flex items-center gap-3 rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-3 text-sm font-medium text-[var(--status-success-text)]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Your verified skills meet all requirements for your active tasks.
              </span>
            </div>
          ) : (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-3 text-sm text-[var(--status-warning-text)]"
            >
              <div className="flex items-center gap-2.5 font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {skillGaps.length}{' '}
                  {skillGaps.length === 1 ? 'skill needs' : 'skills need'} attention across your active tasks.
                </span>
              </div>
              <Link
                to="/employee/profile"
                className="text-xs font-semibold underline hover:opacity-80"
              >
                Request verification in My Profile
              </Link>
            </div>
          )}

          {/* One Clean Task-by-Task Comparison List */}
          <div className="divide-y divide-[var(--color-border)] rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)]">
            {tasks.map((task) => {
              const deadlineText = formatDate(task.deadline);
              return (
                <section key={task.allocation_id} className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-base font-bold text-[var(--color-text)]">
                        {task.task_title}
                      </h2>
                      {task.priority && (
                        <PriorityBadge priority={formatLabel(task.priority)} />
                      )}
                    </div>
                    {deadlineText && (
                      <span className="inline-flex items-center gap-1 text-xs text-[var(--color-muted)]">
                        <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                        Due {deadlineText}
                      </span>
                    )}
                  </div>

                  {task.requirements.length === 0 ? (
                    <p className="mt-3 text-xs text-[var(--color-muted)]">
                      No specific skills are required for this task.
                    </p>
                  ) : (
                    <ul className="mt-4 divide-y divide-[var(--color-border)]/70">
                      {task.requirements.map((req) => {
                        const statusCfg =
                          STATUS_DISPLAY[req.status] || STATUS_DISPLAY.missing;
                        const StatusIcon = statusCfg.icon;
                        const hint = getActionHint(req);

                        return (
                          <li
                            key={`${task.allocation_id}-${req.skill_id}`}
                            className="flex flex-col gap-2 py-3.5 first:pt-1 last:pb-1 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-[var(--color-text)]">
                                  {req.skill_name}
                                </span>
                                <span className="text-xs text-[var(--color-muted)]">
                                  ({formatLabel(req.importance)})
                                </span>
                              </div>

                              <p className="text-xs text-[var(--color-text-secondary)]">
                                Your verified level:{' '}
                                <strong className="font-semibold text-[var(--color-text)]">
                                  {req.employee_proficiency
                                    ? formatLabel(req.employee_proficiency)
                                    : 'None'}
                                </strong>
                                {' · '}
                                Needed:{' '}
                                <strong className="font-semibold text-[var(--color-text)]">
                                  {formatLabel(req.required_proficiency)}
                                </strong>
                              </p>

                              {hint && (
                                <p className="text-xs text-[var(--color-muted)]">
                                  {hint}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusCfg.badgeClass}`}
                              >
                                <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                {statusCfg.label}
                              </span>
                              {req.awaiting_verification && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--status-warning-text)]">
                                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                                  Awaiting Verification
                                </span>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>

          {unverifiedSkills.length > 0 && (
            <p className="text-xs text-[var(--color-muted)]">
              Note: Unverified skills on your profile ({unverifiedSkills.map((s) => s.skill_name).join(', ')}) do not count as matched until verified by your manager.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
