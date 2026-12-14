import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCircle,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingState } from '../../components/common/LoadingState';
import { PageHeader } from '../../components/common/PageHeader';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  createMySkillRequest,
  getAvailableSkills,
  getMyProfile,
  getMySkillRequests,
  getMySkills,
} from '../../services/profileService';

const PROFICIENCY_OPTIONS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'expert', label: 'Expert' },
];

const ALLOWED_PROFICIENCIES = new Set(PROFICIENCY_OPTIONS.map((opt) => opt.value));

function getInitials(name, email) {
  const source = (name || email || 'SB').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatNumberLabel(value, singular, plural) {
  if (value === null || value === undefined || value === '') {
    return 'Not specified';
  }
  const num = Number(value);
  if (Number.isNaN(num)) {
    return String(value);
  }
  return `${num} ${num === 1 ? singular : plural}`;
}

function formatProficiencyLabel(value) {
  if (!value) return 'Not specified';
  return String(value).replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function parseYearsOfExperience(rawValue) {
  const trimmed = String(rawValue ?? '').trim();
  if (!trimmed) {
    return { valid: true, value: 0 };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      valid: false,
      error: 'Years of experience must be a number of 0 or greater.',
    };
  }
  return { valid: true, value: parsed };
}

export function MyProfile() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [skills, setSkills] = useState([]);
  const [availableSkills, setAvailableSkills] = useState([]);
  const [skillRequests, setSkillRequests] = useState([]);
  const [skillsLoading, setSkillsLoading] = useState(true);
  const [skillsError, setSkillsError] = useState('');
  const [skillsReloadKey, setSkillsReloadKey] = useState(0);

  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestMode, setRequestMode] = useState('catalog');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [newSkillId, setNewSkillId] = useState('');
  const [customSkillName, setCustomSkillName] = useState('');
  const [newProficiency, setNewProficiency] = useState('intermediate');
  const [newYears, setNewYears] = useState('0');
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const [skillActionError, setSkillActionError] = useState('');
  const [skillActionSuccess, setSkillActionSuccess] = useState('');

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setError('');
    setSkillsLoading(true);
    setSkillsError('');
    setSkillActionError('');
    setSkillActionSuccess('');
    setReloadKey((prev) => prev + 1);
    setSkillsReloadKey((prev) => prev + 1);
  }, []);

  const handleRetrySkills = useCallback(() => {
    setSkillsLoading(true);
    setSkillsError('');
    setSkillActionError('');
    setSkillsReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    getMyProfile(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setProfile(data);
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError' && !controller.signal.aborted) {
          setError(err?.message || 'Unable to load your profile.');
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
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      getMySkills(controller.signal),
      getAvailableSkills(controller.signal).catch((catalogErr) => {
        if (catalogErr?.name === 'AbortError') throw catalogErr;
        return { skills: [] };
      }),
      getMySkillRequests(controller.signal).catch((reqErr) => {
        if (reqErr?.name === 'AbortError') throw reqErr;
        return { requests: [] };
      }),
    ])
      .then(([mySkillsRes, availableRes, requestsRes]) => {
        if (controller.signal.aborted) return;
        setSkills(Array.isArray(mySkillsRes?.skills) ? mySkillsRes.skills : []);
        setAvailableSkills(
          Array.isArray(availableRes?.skills) ? availableRes.skills : []
        );
        setSkillRequests(
          Array.isArray(requestsRes?.requests) ? requestsRes.requests : []
        );
      })
      .catch((err) => {
        if (err?.name !== 'AbortError' && !controller.signal.aborted) {
          setSkillsError(err?.message || 'Unable to load your skills.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setSkillsLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [skillsReloadKey]);

  const unaddedAvailableSkills = useMemo(() => {
    const existingIds = new Set(
      skills.map((item) => item?.skills?.skill_id).filter(Boolean)
    );
    return availableSkills.filter((skill) => !existingIds.has(skill.skill_id));
  }, [availableSkills, skills]);

  const filteredCatalogSkills = useMemo(() => {
    const query = catalogSearch.trim().toLowerCase();
    const source = unaddedAvailableSkills;
    if (!query) return source;
    return source.filter((skill) =>
      `${skill.skill_name || ''} ${skill.category || ''}`
        .toLowerCase()
        .includes(query)
    );
  }, [unaddedAvailableSkills, catalogSearch]);

  const effectiveRequestSkillId = useMemo(() => {
    if (
      newSkillId &&
      filteredCatalogSkills.some((item) => item.skill_id === newSkillId)
    ) {
      return newSkillId;
    }
    return filteredCatalogSkills[0]?.skill_id || '';
  }, [newSkillId, filteredCatalogSkills]);

  const handleToggleRequestForm = () => {
    setSkillActionError('');
    setSkillActionSuccess('');
    setShowRequestForm((prev) => {
      const next = !prev;
      if (next) {
        setRequestMode(unaddedAvailableSkills.length > 0 ? 'catalog' : 'custom');
        setCatalogSearch('');
        setNewSkillId(unaddedAvailableSkills[0]?.skill_id || '');
        setCustomSkillName('');
        setNewProficiency('intermediate');
        setNewYears('0');
      }
      return next;
    });
  };

  const handleSubmitSkillRequest = async (event) => {
    event.preventDefault();
    if (submittingRequest) return;

    setSkillActionError('');
    setSkillActionSuccess('');

    if (!ALLOWED_PROFICIENCIES.has(newProficiency)) {
      setSkillActionError('Please select a valid proficiency level.');
      return;
    }

    const yearsCheck = parseYearsOfExperience(newYears);
    if (!yearsCheck.valid) {
      setSkillActionError(yearsCheck.error);
      return;
    }

    let payload;
    if (requestMode === 'catalog') {
      if (!effectiveRequestSkillId) {
        setSkillActionError('Please select a catalog skill or switch to requesting a new skill.');
        return;
      }
      payload = {
        skill_id: effectiveRequestSkillId,
        proficiency_level: newProficiency,
        years_of_experience: yearsCheck.value,
      };
    } else {
      const trimmedCustom = customSkillName.trim();
      if (!trimmedCustom) {
        setSkillActionError('Please enter the name of the skill you want to request.');
        return;
      }
      payload = {
        requested_skill_name: trimmedCustom,
        proficiency_level: newProficiency,
        years_of_experience: yearsCheck.value,
      };
    }

    setSubmittingRequest(true);
    try {
      await createMySkillRequest(payload);
      const updatedRequests = await getMySkillRequests();
      setSkillRequests(
        Array.isArray(updatedRequests?.requests) ? updatedRequests.requests : []
      );
      setShowRequestForm(false);
      setCatalogSearch('');
      setNewSkillId('');
      setCustomSkillName('');
      setNewYears('0');
      setSkillActionSuccess('Skill request submitted to your manager for approval.');
    } catch (err) {
      setSkillActionError(err?.message || 'Unable to submit skill request.');
    } finally {
      setSubmittingRequest(false);
    }
  };

  const headerActions = (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={handleRefresh}
        disabled={loading || skillsLoading}
      >
        <RefreshCw
          className={`h-3.5 w-3.5 ${loading || skillsLoading ? 'animate-spin' : ''}`}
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
          title="My Profile"
          subtitle="View your account identity, role details, and verified skills."
          actions={headerActions}
        />
        <LoadingState label="Loading your profile..." rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="My Profile"
          subtitle="View your account identity, role details, and verified skills."
          actions={headerActions}
        />
        <ErrorState
          title="Unable to load profile"
          message={error}
          onRetry={handleRefresh}
        />
      </div>
    );
  }

  const user = profile?.user || null;
  const employee = profile?.employee || null;

  if (!user && !employee) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="My Profile"
          subtitle="View your account identity, role details, and verified skills."
          actions={headerActions}
        />
        <EmptyState
          icon={UserCircle}
          title="No profile data available"
          description="No user or employee profile was returned for your account."
          action={
            <Button variant="secondary" size="sm" onClick={handleRefresh}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reload</span>
            </Button>
          }
        />
      </div>
    );
  }

  const displayName = user?.name || user?.email || 'Employee';
  const initials = getInitials(user?.name, user?.email);

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Profile"
        subtitle="View your account identity, role details, and verified skills."
        badge={
          user?.account_status ? (
            <StatusBadge status={user.account_status} />
          ) : null
        }
        actions={headerActions}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Account Overview Card */}
        <section className="overflow-hidden rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-card)] lg:col-span-5">
          <div className="rounded-2xl bg-[var(--color-accent)]/35 p-6">
            <div className="flex items-center gap-4">
              <Avatar initials={initials} alt={displayName} size="xl" />
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-wider text-[var(--color-primary)] uppercase">
                  {user?.role || 'Employee'}
                </p>
                <h2 className="truncate text-xl font-bold tracking-tight text-[var(--color-text)]">
                  {displayName}
                </h2>
                <p className="mt-0.5 truncate text-sm text-[var(--color-text-secondary)]">
                  {employee?.job_role || 'Role title not specified'}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-3 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-4 py-3">
              <span className="flex items-center gap-2 text-xs font-semibold text-[var(--color-muted)]">
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                Email
              </span>
              <span className="truncate text-sm font-semibold text-[var(--color-text)]">
                {user?.email || 'Not specified'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-4 py-3">
              <span className="flex items-center gap-2 text-xs font-semibold text-[var(--color-muted)]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Account Status
              </span>
              {user?.account_status ? (
                <StatusBadge status={user.account_status} />
              ) : (
                <span className="text-sm font-medium text-[var(--color-muted)]">
                  Not specified
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-4 py-3">
              <span className="text-xs font-semibold text-[var(--color-muted)]">
                User ID
              </span>
              <span className="truncate font-mono text-xs text-[var(--color-text-secondary)]">
                {user?.user_id || 'Not specified'}
              </span>
            </div>
          </div>
        </section>

        {/* Employee Workforce Details Card */}
        <section className="flex flex-col justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] lg:col-span-7">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-accent-soft)] text-[var(--color-primary)]">
                  <Briefcase className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--color-text)] sm:text-lg">
                    Employee Profile
                  </h2>
                  <p className="text-xs text-[var(--color-muted)]">
                    Department, experience, and capacity information
                  </p>
                </div>
              </div>
              {employee?.availability_status && (
                <StatusBadge status={employee.availability_status} />
              )}
            </div>

            {!employee ? (
              <div className="mt-6">
                <EmptyState
                  icon={Briefcase}
                  title="No employee details found"
                  description="An employee record has not been linked to this account yet."
                />
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
                  <p className="text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">
                    Department
                  </p>
                  <p className="mt-1.5 text-base font-bold text-[var(--color-text)]">
                    {employee.department || 'Not specified'}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
                  <p className="text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">
                    Job Role
                  </p>
                  <p className="mt-1.5 text-base font-bold text-[var(--color-text)]">
                    {employee.job_role || 'Not specified'}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
                  <p className="text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">
                    Experience
                  </p>
                  <p className="mt-1.5 text-base font-bold text-[var(--color-text)]">
                    {formatNumberLabel(employee.experience_years, 'year', 'years')}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Weekly Capacity
                  </p>
                  <p className="mt-1.5 text-base font-bold text-[var(--color-text)]">
                    {formatNumberLabel(employee.weekly_capacity_hours, 'hr / week', 'hrs / week')}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
                  <p className="text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">
                    Availability Status
                  </p>
                  <div className="mt-2">
                    {employee.availability_status ? (
                      <StatusBadge status={employee.availability_status} />
                    ) : (
                      <span className="text-sm font-medium text-[var(--color-muted)]">
                        Not specified
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4">
                  <p className="text-xs font-semibold tracking-wide text-[var(--color-muted)] uppercase">
                    Employee ID
                  </p>
                  <p className="mt-1.5 truncate font-mono text-xs font-semibold text-[var(--color-text-secondary)]">
                    {employee.employee_id || 'Not specified'}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 rounded-xl border border-dashed border-[var(--color-border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-xs text-[var(--color-text-secondary)]">
            Profile data is loaded live from FastAPI (`GET /api/profile`) using your authenticated Supabase session.
          </div>
        </section>
      </div>

      {/* My Skills Section */}
      <section
        aria-label="My Skills"
        className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--color-accent)] text-[var(--color-primary)]">
              <Award className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--color-text)] sm:text-lg">
                My Skills
              </h2>
              <p className="text-xs text-[var(--color-muted)]">
                View your manager-verified skills or submit a skill request for manager approval
              </p>
            </div>
          </div>

          {!skillsLoading && !skillsError && (
            <Button
              variant={showRequestForm ? 'secondary' : 'primary'}
              size="sm"
              onClick={handleToggleRequestForm}
            >
              {showRequestForm ? (
                <>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Request Skill</span>
                </>
              )}
            </Button>
          )}
        </div>

        {skillActionError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-4 py-3 text-xs font-medium text-[var(--status-error-text)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{skillActionError}</span>
          </div>
        )}

        {skillActionSuccess && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-3 text-xs font-medium text-[var(--status-success-text)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{skillActionSuccess}</span>
          </div>
        )}

        {/* Request Skill Form */}
        {showRequestForm && (
          <form
            onSubmit={handleSubmitSkillRequest}
            className="mt-5 rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[var(--color-text)]">
                  Request Skill Verification
                </h3>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                  Requests remain Pending until reviewed and approved by your manager.
                </p>
              </div>
              <div className="inline-flex rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setRequestMode('catalog')}
                  className={`rounded-full px-3 py-1 transition-colors ${
                    requestMode === 'catalog'
                      ? 'bg-[var(--color-primary)] text-white'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text)]'
                  }`}
                >
                  Existing Catalog
                </button>
                <button
                  type="button"
                  onClick={() => setRequestMode('custom')}
                  className={`rounded-full px-3 py-1 transition-colors ${
                    requestMode === 'custom'
                      ? 'bg-[var(--color-primary)] text-white'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text)]'
                  }`}
                >
                  New Skill Name
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
              {requestMode === 'catalog' ? (
                <div className="space-y-2 md:col-span-5">
                  <label
                    htmlFor="request-skill-search"
                    className="block text-xs font-semibold text-[var(--color-text)]"
                  >
                    Search &amp; Select Catalog Skill
                  </label>
                  <input
                    id="request-skill-search"
                    type="text"
                    placeholder="Filter catalog skills..."
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    disabled={submittingRequest}
                    className="h-9 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--color-text)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-primary)] focus:outline-none"
                  />
                  <select
                    id="request-skill-select"
                    disabled={submittingRequest || filteredCatalogSkills.length === 0}
                    value={effectiveRequestSkillId}
                    onChange={(e) => setNewSkillId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-2 focus:outline-[var(--color-accent)]/60"
                  >
                    {filteredCatalogSkills.length === 0 ? (
                      <option value="">No matching catalog skills</option>
                    ) : (
                      filteredCatalogSkills.map((skill) => (
                        <option key={skill.skill_id} value={skill.skill_id}>
                          {skill.skill_name}
                          {skill.category ? ` (${skill.category})` : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : (
                <div className="md:col-span-5">
                  <label
                    htmlFor="request-custom-skill"
                    className="block text-xs font-semibold text-[var(--color-text)]"
                  >
                    New Skill Name
                  </label>
                  <input
                    id="request-custom-skill"
                    type="text"
                    placeholder="e.g., LangGraph, Kubernetes..."
                    disabled={submittingRequest}
                    value={customSkillName}
                    onChange={(e) => setCustomSkillName(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--color-text)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-primary)] focus:outline-2 focus:outline-[var(--color-accent)]/60"
                  />
                </div>
              )}

              <div className="md:col-span-3">
                <label
                  htmlFor="request-skill-proficiency"
                  className="block text-xs font-semibold text-[var(--color-text)]"
                >
                  Proficiency
                </label>
                <select
                  id="request-skill-proficiency"
                  disabled={submittingRequest}
                  value={newProficiency}
                  onChange={(e) => setNewProficiency(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-2 focus:outline-[var(--color-accent)]/60"
                >
                  {PROFICIENCY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="request-skill-years"
                  className="block text-xs font-semibold text-[var(--color-text)]"
                >
                  Years Exp.
                </label>
                <input
                  id="request-skill-years"
                  type="number"
                  min={0}
                  step="0.5"
                  placeholder="0"
                  disabled={submittingRequest}
                  value={newYears}
                  onChange={(e) => setNewYears(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-[var(--color-border)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--color-text)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-primary)] focus:outline-2 focus:outline-[var(--color-accent)]/60"
                />
              </div>

              <div className="md:col-span-2">
                <Button
                  type="submit"
                  disabled={submittingRequest}
                  className="w-full"
                >
                  {submittingRequest ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Submitting</span>
                    </>
                  ) : (
                    <span>Submit Request</span>
                  )}
                </Button>
              </div>
            </div>
          </form>
        )}

        {/* Skills List (Read-Only) */}
        <div className="mt-5">
          {skillsLoading ? (
            <LoadingState label="Loading your skills..." rows={3} />
          ) : skillsError ? (
            <ErrorState
              title="Unable to load skills"
              message={skillsError}
              onRetry={handleRetrySkills}
            />
          ) : skills.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No skills added yet"
              description="Submit a skill request to have your manager verify and add skills to your profile."
              action={
                !showRequestForm ? (
                  <Button variant="secondary" size="sm" onClick={handleToggleRequestForm}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Request Your First Skill</span>
                  </Button>
                ) : null
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {skills.map((item) => {
                const skillInfo = item?.skills || {};

                return (
                  <div
                    key={item.employee_skill_id}
                    className="flex flex-col justify-between rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] p-4.5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-[var(--color-text)]">
                            {skillInfo.skill_name || 'Skill'}
                          </h3>
                          {skillInfo.category && (
                            <p className="mt-0.5 text-xs font-medium text-[var(--color-muted)]">
                              {skillInfo.category}
                            </p>
                          )}
                        </div>

                        <span className="shrink-0 rounded-full bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-xs font-bold text-[var(--color-primary)]">
                          {formatProficiencyLabel(item.proficiency_level)}
                        </span>
                      </div>

                      {skillInfo.description && (
                        <p className="mt-2 text-xs leading-relaxed text-[var(--color-text-secondary)]">
                          {skillInfo.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border)] pt-3">
                      <span className="text-xs font-medium text-[var(--color-text-secondary)]">
                        Experience:{' '}
                        <strong className="text-[var(--color-text)]">
                          {formatNumberLabel(item.years_of_experience, 'year', 'years')}
                        </strong>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.is_verified
                            ? 'bg-[var(--status-success-bg)] text-[var(--status-success-text)]'
                            : 'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)]'
                        }`}
                      >
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        <span>{item.is_verified ? 'Verified' : 'Unverified'}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Submitted Skill Requests History */}
        {!skillsLoading && !skillsError && (
          <div className="mt-6 border-t border-[var(--color-border)] pt-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--color-text)]">
                My Skill Requests ({skillRequests.length})
              </h3>
              <span className="text-xs text-[var(--color-muted)]">
                Reviewed by your assigned manager
              </span>
            </div>

            {skillRequests.length === 0 ? (
              <p className="rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-4 py-3 text-xs text-[var(--color-muted)]">
                You have not submitted any skill requests yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {skillRequests.map((req) => (
                  <div
                    key={req.request_id}
                    className="flex flex-col gap-2 rounded-2xl border border-[var(--color-border)] bg-[var(--bg-canvas)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--color-text)]">
                          {req.requested_skill_name}
                        </span>
                        <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-muted)]">
                          {req.is_catalog_skill ? 'Catalog Skill' : 'New Skill'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
                        {formatProficiencyLabel(req.proficiency_level)} &middot;{' '}
                        {formatNumberLabel(req.years_of_experience, 'year', 'years')} exp
                        {req.created_at
                          ? ` · Requested ${new Date(req.created_at).toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>
                    <StatusBadge status={formatProficiencyLabel(req.status)} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
