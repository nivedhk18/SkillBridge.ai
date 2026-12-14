import { SkillCatalogPicker } from '../../components/common/SkillCatalogPicker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { PageHeader } from '../../components/common/PageHeader';
import { LoadingState } from '../../components/common/LoadingState';
import { ErrorState } from '../../components/common/ErrorState';
import { EmptyState } from '../../components/common/EmptyState';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  addManagerEmployeeSkill,
  approveManagerEmployeeSkillRequest,
  deleteManagerEmployeeSkill,
  getManagerAvailableSkills,
  getManagerEmployeeDetail,
  getManagerEmployeeSkillRequests,
  rejectManagerEmployeeSkillRequest,
  updateManagerEmployeeSkill,
} from '../../services/managerEmployeesService';

const PROFICIENCY_OPTIONS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'expert', label: 'Expert' },
];

const PROFICIENCY_BADGE_STYLES = {
  beginner: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--color-border)]',
  intermediate: 'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-transparent',
  advanced: 'bg-[var(--color-accent-soft)] text-[var(--color-primary)] border-[var(--color-primary)]/20',
  expert: 'bg-[var(--color-primary)] text-white border-transparent',
};

function getInitials(name, email) {
  const source = (name || '').trim() || (email || '').trim();
  if (!source) return 'EM';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatProficiencyLabel(level) {
  if (!level) return 'Unknown';
  return level.charAt(0).toUpperCase() + level.slice(1);
}

function formatDateTime(value) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function parseYearsOfExperience(rawValue) {
  const trimmed = String(rawValue ?? '').trim();
  if (trimmed === '') return { valid: true, value: 0 };
  const parsed = Number(trimmed);
  if (Number.isNaN(parsed) || !Number.isFinite(parsed) || parsed < 0) {
    return { valid: false, value: 0 };
  }
  return { valid: true, value: parsed };
}

export function EmployeeDetail() {
  const { employeeId } = useParams();

  const [employee, setEmployee] = useState(null);
  const [skills, setSkills] = useState([]);
  const [availableSkills, setAvailableSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add skill form state
  const [selectedSkillId, setSelectedSkillId] = useState('');
  const [addProficiency, setAddProficiency] = useState('intermediate');
  const [addYears, setAddYears] = useState('');
  const [addingSkill, setAddingSkill] = useState(false);

  // Edit skill state
  const [editingSkillId, setEditingSkillId] = useState(null);
  const [editProficiency, setEditProficiency] = useState('intermediate');
  const [editYears, setEditYears] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Verify / Delete state
  const [verifyingSkillId, setVerifyingSkillId] = useState(null);
  const [skillToDelete, setSkillToDelete] = useState(null);
  const [deletingSkill, setDeletingSkill] = useState(false);

  // Skill Requests state
  const [skillRequests, setSkillRequests] = useState([]);
  const [reviewingRequestId, setReviewingRequestId] = useState(null);

  // Feedback banners
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const fetchEmployeeAndCatalog = useCallback(async (signal, epoch) => {
    const [detailData, catalogData, requestsData] = await Promise.all([
      getManagerEmployeeDetail(employeeId, signal),
      getManagerAvailableSkills(signal),
      getManagerEmployeeSkillRequests(employeeId, signal).catch((err) => {
        if (err?.name === 'AbortError') throw err;
        return { requests: [] };
      }),
    ]);

    if (signal?.aborted || epoch !== requestEpochRef.current) return;

    setEmployee(detailData?.employee ?? null);
    setSkills(Array.isArray(detailData?.skills) ? detailData.skills : []);
    setAvailableSkills(Array.isArray(catalogData?.skills) ? catalogData.skills : []);
    setSkillRequests(Array.isArray(requestsData?.requests) ? requestsData.requests : []);
    setError('');
  }, [employeeId]);

  const refreshDetailOnly = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    const detailData = await getManagerEmployeeDetail(employeeId, controller.signal);
    if (controller.signal.aborted || epoch !== requestEpochRef.current) return;

    setEmployee(detailData?.employee ?? null);
    setSkills(Array.isArray(detailData?.skills) ? detailData.skills : []);
  }, [employeeId]);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        await fetchEmployeeAndCatalog(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load employee profile.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [fetchEmployeeAndCatalog]);

  const handleRetry = useCallback(() => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    setLoading(true);
    setError('');

    (async () => {
      try {
        await fetchEmployeeAndCatalog(controller.signal, epoch);
      } catch (err) {
        if (
          err?.name === 'AbortError' ||
          controller.signal.aborted ||
          epoch !== requestEpochRef.current
        ) {
          return;
        }
        setError(err?.message || 'Unable to load employee profile.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();
  }, [fetchEmployeeAndCatalog]);

  const unassignedSkills = useMemo(() => {
    const assignedIds = new Set(skills.map((item) => item.skill_id));
    return availableSkills
      .filter((item) => !assignedIds.has(item.skill_id))
      .sort((a, b) => (a.skill_name || '').localeCompare(b.skill_name || ''));
  }, [availableSkills, skills]);

  const effectiveSelectedSkillId = useMemo(() => {
    if (
      selectedSkillId &&
      unassignedSkills.some((item) => item.skill_id === selectedSkillId)
    ) {
      return selectedSkillId;
    }
    return unassignedSkills[0]?.skill_id || '';
  }, [selectedSkillId, unassignedSkills]);

  const handleAddSkill = async (e) => {
    e.preventDefault();
    setActionError('');
    setActionSuccess('');

    if (!effectiveSelectedSkillId) {
      setActionError('Please select a skill from the catalog.');
      return;
    }

    const yearsParsed = parseYearsOfExperience(addYears);
    if (!yearsParsed.valid) {
      setActionError('Years of experience must be a non-negative number.');
      return;
    }

    setAddingSkill(true);
    try {
      await addManagerEmployeeSkill(employeeId, {
        skill_id: effectiveSelectedSkillId,
        proficiency_level: addProficiency,
        years_of_experience: yearsParsed.value,
      });
      await refreshDetailOnly();
      setSelectedSkillId('');
      setAddProficiency('intermediate');
      setAddYears('');
      setActionSuccess('Skill added to employee profile (starts unverified).');
    } catch (err) {
      setActionError(err?.message || 'Failed to add skill.');
    } finally {
      setAddingSkill(false);
    }
  };

  const handleStartEdit = (skill) => {
    setActionError('');
    setActionSuccess('');
    setEditingSkillId(skill.employee_skill_id);
    setEditProficiency(skill.proficiency_level || 'intermediate');
    setEditYears(
      skill.years_of_experience !== null && skill.years_of_experience !== undefined
        ? String(skill.years_of_experience)
        : '',
    );
  };

  const handleCancelEdit = () => {
    setEditingSkillId(null);
    setEditProficiency('intermediate');
    setEditYears('');
  };

  const handleSaveEdit = async (employeeSkillId) => {
    setActionError('');
    setActionSuccess('');

    const yearsParsed = parseYearsOfExperience(editYears);
    if (!yearsParsed.valid) {
      setActionError('Years of experience must be a non-negative number.');
      return;
    }

    setSavingEdit(true);
    try {
      await updateManagerEmployeeSkill(employeeId, employeeSkillId, {
        proficiency_level: editProficiency,
        years_of_experience: yearsParsed.value,
      });
      await refreshDetailOnly();
      setEditingSkillId(null);
      setActionSuccess('Skill updated successfully.');
    } catch (err) {
      setActionError(err?.message || 'Failed to update skill.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleVerification = async (skill) => {
    setActionError('');
    setActionSuccess('');
    setVerifyingSkillId(skill.employee_skill_id);

    try {
      const nextVerified = !skill.is_verified;
      await updateManagerEmployeeSkill(employeeId, skill.employee_skill_id, {
        is_verified: nextVerified,
      });
      await refreshDetailOnly();
      setActionSuccess(
        nextVerified
          ? `"${skill.skill_name}" marked as verified.`
          : `"${skill.skill_name}" marked as unverified.`,
      );
    } catch (err) {
      setActionError(err?.message || 'Failed to update verification status.');
    } finally {
      setVerifyingSkillId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!skillToDelete) return;
    setActionError('');
    setActionSuccess('');
    setDeletingSkill(true);

    try {
      await deleteManagerEmployeeSkill(employeeId, skillToDelete.employee_skill_id);
      const removedName = skillToDelete.skill_name;
      setSkillToDelete(null);
      if (editingSkillId === skillToDelete.employee_skill_id) {
        setEditingSkillId(null);
      }
      await refreshDetailOnly();
      setActionSuccess(`Removed "${removedName}" from employee skills.`);
    } catch (err) {
      setActionError(err?.message || 'Failed to remove skill.');
    } finally {
      setDeletingSkill(false);
    }
  };

  const handleApproveSkillRequest = async (req) => {
    if (reviewingRequestId) return;
    setActionError('');
    setActionSuccess('');
    setReviewingRequestId(req.request_id);

    try {
      await approveManagerEmployeeSkillRequest(employeeId, req.request_id);
      const [detailData, catalogData, requestsData] = await Promise.all([
        getManagerEmployeeDetail(employeeId),
        getManagerAvailableSkills(),
        getManagerEmployeeSkillRequests(employeeId),
      ]);
      setEmployee(detailData?.employee ?? null);
      setSkills(Array.isArray(detailData?.skills) ? detailData.skills : []);
      setAvailableSkills(Array.isArray(catalogData?.skills) ? catalogData.skills : []);
      setSkillRequests(Array.isArray(requestsData?.requests) ? requestsData.requests : []);
      setActionSuccess(`Approved and verified "${req.requested_skill_name}".`);
    } catch (err) {
      setActionError(err?.message || 'Failed to approve skill request.');
    } finally {
      setReviewingRequestId(null);
    }
  };

  const handleRejectSkillRequest = async (req) => {
    if (reviewingRequestId) return;
    setActionError('');
    setActionSuccess('');
    setReviewingRequestId(req.request_id);

    try {
      await rejectManagerEmployeeSkillRequest(employeeId, req.request_id);
      const requestsData = await getManagerEmployeeSkillRequests(employeeId);
      setSkillRequests(Array.isArray(requestsData?.requests) ? requestsData.requests : []);
      setActionSuccess(`Rejected skill request "${req.requested_skill_name}".`);
    } catch (err) {
      setActionError(err?.message || 'Failed to reject skill request.');
    } finally {
      setReviewingRequestId(null);
    }
  };

  const displayName = employee?.name?.trim() || 'Team Member';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/manager/employees"
          className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Employee Directory
        </Link>
      </div>

      <PageHeader
        title={loading ? 'Employee Profile' : displayName}
        subtitle="Inspect employee details and manage manager-verified skill records."
        actions={
          !loading ? (
            <Button variant="secondary" size="sm" onClick={handleRetry}>
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
          ) : null
        }
      />

      {loading ? (
        <LoadingState label="Loading employee profile and skills..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Could not load employee"
          message={error}
          onRetry={handleRetry}
        />
      ) : !employee ? (
        <EmptyState
          title="Employee not found"
          description="This employee could not be found in your team."
          action={
            <Link
              to="/manager/employees"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--color-primary-hover)]"
            >
              Return to Directory
            </Link>
          }
        />
      ) : (
        <>
          {/* Employee Profile Card */}
          <section className="rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-4">
                <Avatar
                  initials={getInitials(employee.name, employee.email)}
                  alt={displayName}
                  size="lg"
                />
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                      {displayName}
                    </h2>
                    <StatusBadge status={employee.availability_status || 'unknown'} />
                    {employee.account_status && employee.account_status !== 'active' ? (
                      <StatusBadge status={employee.account_status} showDot={false} />
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5" />
                      {employee.email || 'No email on file'}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Briefcase className="h-3.5 w-3.5" />
                      {employee.job_role || 'Role not set'}
                      {employee.department ? ` · ${employee.department}` : ''}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-[var(--bg-subtle)] px-4 py-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                    Weekly Capacity
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                    <Clock className="h-4 w-4 text-[var(--color-primary)]" />
                    {employee.weekly_capacity_hours !== null &&
                    employee.weekly_capacity_hours !== undefined
                      ? `${employee.weekly_capacity_hours} hrs/wk`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-2xl bg-[var(--bg-subtle)] px-4 py-3">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                    Experience
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {employee.experience_years !== null &&
                    employee.experience_years !== undefined
                      ? `${employee.experience_years} ${
                          Number(employee.experience_years) === 1 ? 'year' : 'years'
                        }`
                      : '—'}
                  </p>
                </div>
                <div className="col-span-2 rounded-2xl bg-[var(--color-accent-soft)] px-4 py-3 sm:col-span-1">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-primary)]">
                    Verified Skills
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[var(--color-primary)]">
                    <ShieldCheck className="h-4 w-4" />
                    {employee.verified_skill_count ?? 0} / {employee.skill_count ?? skills.length}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {actionError ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--status-error-text)]/20 bg-[var(--status-error-bg)] px-4 py-3 text-sm text-[var(--status-error-text)]"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError('')}
                className="rounded-full p-1 hover:bg-black/5"
                aria-label="Dismiss error"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {actionSuccess ? (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--status-success-text)]/20 bg-[var(--status-success-bg)] px-4 py-3 text-sm text-[var(--status-success-text)]"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {actionSuccess}
              </span>
              <button
                type="button"
                onClick={() => setActionSuccess('')}
                className="rounded-full p-1 hover:bg-black/5"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {/* Add Skill Section */}
          <section className="rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  Add Skill to Employee
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  New skills start as unverified until you verify them.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleAddSkill}
              className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end"
            >
              <div className="sm:col-span-5">
                <label
                  htmlFor="add-skill-select"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Skill
                </label>
                <SkillCatalogPicker
                  id="add-skill-select"
                  label="Skill"
                  options={unassignedSkills}
                  value={effectiveSelectedSkillId}
                  onChange={setSelectedSkillId}
                  disabled={addingSkill}
                  onCreated={(skill) => {
                    if (skills.some((item) => item.skill_id === skill.skill_id)) {
                      return `${skill.skill_name} is already assigned to this employee.`;
                    }
                    setAvailableSkills((items) => items.some((item) => item.skill_id === skill.skill_id)
                      ? items : [...items, skill]);
                    setSelectedSkillId(skill.skill_id);
                    return `${skill.skill_name} selected.`;
                  }}
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="add-skill-proficiency"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Proficiency
                </label>
                <select
                  id="add-skill-proficiency"
                  value={addProficiency}
                  onChange={(e) => setAddProficiency(e.target.value)}
                  disabled={addingSkill}
                  className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
                >
                  {PROFICIENCY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="add-skill-years"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Years Exp.
                </label>
                <input
                  id="add-skill-years"
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder="0"
                  value={addYears}
                  onChange={(e) => setAddYears(e.target.value)}
                  disabled={addingSkill}
                  className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={addingSkill || !effectiveSelectedSkillId}
                  className="w-full"
                >
                  <Plus className="h-4 w-4" />
                  {addingSkill ? 'Adding...' : 'Add Skill'}
                </Button>
              </div>
            </form>
          </section>

          {/* Skill Requests Section */}
          <section className="rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  Skill Requests
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Review and approve or reject skill requests submitted by {displayName}
                </p>
              </div>
              <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-xs font-semibold text-[var(--text-secondary)]">
                {skillRequests.filter((r) => r.status === 'pending').length} pending
              </span>
            </div>

            {skillRequests.length === 0 ? (
              <p className="rounded-2xl bg-[var(--bg-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                No skill requests submitted by this employee.
              </p>
            ) : (
              <div className="divide-y divide-[var(--color-border)]">
                {skillRequests.map((req) => {
                  const isPending = req.status === 'pending';
                  const isReviewing = reviewingRequestId === req.request_id;
                  const requestedDate = formatDateTime(req.created_at);

                  return (
                    <div
                      key={req.request_id}
                      className="flex flex-col gap-3 py-4 first:pt-1 last:pb-1 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {req.requested_skill_name}
                          </span>
                          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                            {req.is_catalog_skill ? 'Existing Catalog Skill' : 'New Skill'}
                          </span>
                          <StatusBadge status={formatProficiencyLabel(req.status)} />
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Employee: <strong className="font-medium text-[var(--text-primary)]">{req.employee_name || displayName}</strong>
                          {' · '}
                          Proficiency: <strong className="font-medium text-[var(--text-primary)]">{formatProficiencyLabel(req.proficiency_level)}</strong>
                          {' · '}
                          Experience: <strong className="font-medium text-[var(--text-primary)]">{req.years_of_experience} {Number(req.years_of_experience) === 1 ? 'yr' : 'yrs'}</strong>
                          {requestedDate ? ` · Requested ${requestedDate}` : ''}
                        </p>
                      </div>

                      {isPending ? (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => handleApproveSkillRequest(req)}
                            disabled={Boolean(reviewingRequestId)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {isReviewing ? 'Processing...' : 'Approve Request'}
                          </Button>
                          <Button
                            size="sm"
                            variant="tertiary"
                            onClick={() => handleRejectSkillRequest(req)}
                            disabled={Boolean(reviewingRequestId)}
                            className="text-[var(--status-error-text)] hover:bg-[var(--status-error-bg)]"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject Request
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Employee Skills List */}
          <section className="rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">
                  Assigned Skills
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {skills.length} {skills.length === 1 ? 'skill' : 'skills'} recorded for {displayName}
                </p>
              </div>
            </div>

            {skills.length === 0 ? (
              <EmptyState
                icon={Award}
                title="No skills assigned yet"
                description="Use the form above to assign skills from the catalog."
              />
            ) : (
              <div className="divide-y divide-[var(--color-border)]">
                {skills.map((skill) => {
                  const isEditing = editingSkillId === skill.employee_skill_id;
                  const isVerifying = verifyingSkillId === skill.employee_skill_id;
                  const verifiedDate = formatDateTime(skill.verified_at);
                  const proficiencyStyle =
                    PROFICIENCY_BADGE_STYLES[skill.proficiency_level] ||
                    PROFICIENCY_BADGE_STYLES.beginner;

                  return (
                    <div
                      key={skill.employee_skill_id}
                      className="flex flex-col gap-4 py-4 first:pt-1 last:pb-1 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--text-primary)]">
                            {skill.skill_name}
                          </span>
                          {skill.category ? (
                            <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                              {skill.category}
                            </span>
                          ) : null}
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${proficiencyStyle}`}
                          >
                            {formatProficiencyLabel(skill.proficiency_level)}
                          </span>
                          {skill.is_verified ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--status-success-text)]">
                              <ShieldCheck className="h-3 w-3" />
                              Verified
                              {verifiedDate ? ` · ${verifiedDate}` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--status-warning-text)]">
                              <ShieldAlert className="h-3 w-3" />
                              Unverified
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                          <span>
                            Experience:{' '}
                            <strong className="font-medium text-[var(--text-primary)]">
                              {skill.years_of_experience !== null &&
                              skill.years_of_experience !== undefined
                                ? `${skill.years_of_experience} ${
                                    Number(skill.years_of_experience) === 1 ? 'yr' : 'yrs'
                                  }`
                                : 'Not specified'}
                            </strong>
                          </span>
                          {skill.description ? (
                            <span className="truncate">{skill.description}</span>
                          ) : null}
                        </div>

                        {isEditing ? (
                          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-2xl bg-[var(--bg-subtle)] p-3">
                            <div>
                              <label
                                htmlFor={`edit-prof-${skill.employee_skill_id}`}
                                className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                              >
                                Proficiency
                              </label>
                              <select
                                id={`edit-prof-${skill.employee_skill_id}`}
                                value={editProficiency}
                                onChange={(e) => setEditProficiency(e.target.value)}
                                disabled={savingEdit}
                                className="h-9 rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
                              >
                                {PROFICIENCY_OPTIONS.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label
                                htmlFor={`edit-years-${skill.employee_skill_id}`}
                                className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                              >
                                Years Exp.
                              </label>
                              <input
                                id={`edit-years-${skill.employee_skill_id}`}
                                type="number"
                                min="0"
                                step="0.5"
                                placeholder="Optional"
                                value={editYears}
                                onChange={(e) => setEditYears(e.target.value)}
                                disabled={savingEdit}
                                className="h-9 w-28 rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
                              />
                            </div>

                            <div className="flex items-center gap-2">
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => handleSaveEdit(skill.employee_skill_id)}
                                disabled={savingEdit}
                              >
                                {savingEdit ? 'Saving...' : 'Save'}
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={handleCancelEdit}
                                disabled={savingEdit}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant={skill.is_verified ? 'secondary' : 'accent'}
                          onClick={() => handleToggleVerification(skill)}
                          disabled={isVerifying || savingEdit}
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {isVerifying
                            ? 'Updating...'
                            : skill.is_verified
                            ? 'Unverify'
                            : 'Verify'}
                        </Button>

                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            isEditing ? handleCancelEdit() : handleStartEdit(skill)
                          }
                          disabled={isVerifying}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {isEditing ? 'Close' : 'Edit'}
                        </Button>

                        <Button
                          size="sm"
                          variant="tertiary"
                          onClick={() => setSkillToDelete(skill)}
                          disabled={isVerifying || savingEdit}
                          className="text-[var(--status-error-text)] hover:bg-[var(--status-error-bg)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* Delete Confirmation Modal */}
      {skillToDelete ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-skill-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <h3
              id="delete-skill-dialog-title"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Remove Skill
            </h3>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Are you sure you want to remove{' '}
              <strong className="font-semibold text-[var(--text-primary)]">
                {skillToDelete.skill_name}
              </strong>{' '}
              from {displayName}&apos;s profile? This action cannot be undone.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSkillToDelete(null)}
                disabled={deletingSkill}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmDelete}
                disabled={deletingSkill}
                className="bg-[var(--status-error-text)] hover:opacity-90"
              >
                {deletingSkill ? 'Removing...' : 'Remove Skill'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
