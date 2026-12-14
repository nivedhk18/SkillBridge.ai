import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  Clock,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PageHeader } from '../../components/common/PageHeader';
import { LoadingState } from '../../components/common/LoadingState';
import { ErrorState } from '../../components/common/ErrorState';
import { EmptyState } from '../../components/common/EmptyState';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { FilterDropdown } from '../../components/ui/FilterDropdown';
import { SearchInput } from '../../components/ui/SearchInput';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { getManagerEmployees } from '../../services/managerEmployeesService';

const AVAILABILITY_FILTER_OPTIONS = [
  { label: 'All Availability', value: 'all' },
  { label: 'Available', value: 'available' },
  { label: 'Busy', value: 'busy' },
  { label: 'Unavailable', value: 'unavailable' },
];

function getInitials(name, email) {
  const source = (name || '').trim() || (email || '').trim();
  if (!source) return 'EM';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatExperienceYears(years) {
  if (years === null || years === undefined) return '—';
  const numeric = Number(years);
  if (Number.isNaN(numeric)) return '—';
  return `${numeric} ${numeric === 1 ? 'yr' : 'yrs'}`;
}

export function MyEmployees() {
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');

  const requestRef = useRef(null);
  const requestEpochRef = useRef(0);

  const loadEmployees = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    try {
      const data = await getManagerEmployees(controller.signal);
      if (controller.signal.aborted || epoch !== requestEpochRef.current) return;
      setEmployees(Array.isArray(data?.employees) ? data.employees : []);
      setError('');
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted || epoch !== requestEpochRef.current) {
        return;
      }
      setError(err?.message || 'Unable to load your team employees.');
    } finally {
      if (!controller.signal.aborted && epoch === requestEpochRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current = controller;
    const epoch = ++requestEpochRef.current;

    (async () => {
      try {
        const data = await getManagerEmployees(controller.signal);
        if (controller.signal.aborted || epoch !== requestEpochRef.current) return;
        setEmployees(Array.isArray(data?.employees) ? data.employees : []);
        setError('');
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted || epoch !== requestEpochRef.current) {
          return;
        }
        setError(err?.message || 'Unable to load your team employees.');
      } finally {
        if (!controller.signal.aborted && epoch === requestEpochRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setError('');
    void loadEmployees();
  }, [loadEmployees]);

  const departmentOptions = useMemo(() => {
    const unique = new Set();
    employees.forEach((emp) => {
      if (emp?.department && emp.department.trim()) {
        unique.add(emp.department.trim());
      }
    });
    const sorted = Array.from(unique).sort((a, b) => a.localeCompare(b));
    return [
      { label: 'All Departments', value: 'all' },
      ...sorted.map((dept) => ({ label: dept, value: dept })),
    ];
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return employees.filter((emp) => {
      if (availabilityFilter !== 'all') {
        const status = (emp?.availability_status || '').toLowerCase();
        if (status !== availabilityFilter) return false;
      }

      if (departmentFilter !== 'all') {
        const dept = (emp?.department || '').trim();
        if (dept !== departmentFilter) return false;
      }

      if (!normalizedQuery) return true;

      const searchable = [
        emp?.name,
        emp?.email,
        emp?.department,
        emp?.job_role,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return searchable.includes(normalizedQuery);
    });
  }, [employees, searchQuery, availabilityFilter, departmentFilter]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    availabilityFilter !== 'all' ||
    departmentFilter !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    setAvailabilityFilter('all');
    setDepartmentFilter('all');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Directory"
        subtitle="Review your team members, check availability, and manage verified employee skills."
        badge={
          !loading && !error
            ? `${employees.length} ${employees.length === 1 ? 'member' : 'members'}`
            : undefined
        }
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
        <LoadingState label="Loading your team directory..." rows={4} />
      ) : error ? (
        <ErrorState
          title="Could not load employees"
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
        <>
          <div className="flex flex-col gap-3 rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, email, role, or department..."
              ariaLabel="Search employees"
              className="w-full sm:max-w-sm"
            />
            <div className="flex flex-wrap items-center gap-2.5">
              <FilterDropdown
                label="Availability"
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value)}
                options={AVAILABILITY_FILTER_OPTIONS}
              />
              {departmentOptions.length > 1 ? (
                <FilterDropdown
                  label="Department"
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  options={departmentOptions}
                  showIcon={false}
                />
              ) : null}
              {hasActiveFilters ? (
                <Button variant="tertiary" size="sm" onClick={handleResetFilters}>
                  Reset filters
                </Button>
              ) : null}
            </div>
          </div>

          {filteredEmployees.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No matching employees"
              description="Try adjusting your search query or selected filters."
              action={
                <Button variant="secondary" size="sm" onClick={handleResetFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-hidden rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] lg:block">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] bg-[var(--bg-subtle)]/70 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      <th className="px-6 py-3.5">Employee</th>
                      <th className="px-4 py-3.5">Role &amp; Department</th>
                      <th className="px-4 py-3.5">Availability</th>
                      <th className="px-4 py-3.5">Capacity</th>
                      <th className="px-4 py-3.5">Verified Skills</th>
                      <th className="px-6 py-3.5 text-right">Profile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)]">
                    {filteredEmployees.map((emp) => {
                      const displayName = emp?.name?.trim() || 'Team Member';
                      const skillCount = Number(emp?.skill_count ?? 0);
                      const verifiedCount = Number(emp?.verified_skill_count ?? 0);

                      return (
                        <tr
                          key={emp.employee_id}
                          className="transition-colors hover:bg-[var(--bg-subtle)]/40"
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <Avatar
                                initials={getInitials(emp?.name, emp?.email)}
                                alt={displayName}
                                size="md"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                                  {displayName}
                                </p>
                                <p className="truncate text-xs text-[var(--text-secondary)]">
                                  {emp?.email || 'No email on file'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <p className="text-sm font-medium text-[var(--text-primary)]">
                              {emp?.job_role || '—'}
                            </p>
                            <p className="text-xs text-[var(--text-secondary)]">
                              {emp?.department || 'No department'} · {formatExperienceYears(emp?.experience_years)}
                            </p>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex flex-col items-start gap-1">
                              <StatusBadge status={emp?.availability_status || 'unknown'} />
                              {emp?.account_status && emp.account_status !== 'active' ? (
                                <span className="text-[11px] font-medium text-[var(--status-warning-text)]">
                                  Account: {emp.account_status}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-4 py-4 text-sm text-[var(--text-primary)]">
                            {emp?.weekly_capacity_hours !== null &&
                            emp?.weekly_capacity_hours !== undefined
                              ? `${emp.weekly_capacity_hours} hrs/wk`
                              : '—'}
                          </td>
                          <td className="px-4 py-4">
                            <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]">
                              <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                              <span>
                                {verifiedCount} / {skillCount} verified
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <Link
                              to={`/manager/employees/${encodeURIComponent(emp.employee_id)}`}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-primary)] hover:bg-[var(--color-accent-soft)]"
                            >
                              Manage Skills
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile & Tablet Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:hidden">
                {filteredEmployees.map((emp) => {
                  const displayName = emp?.name?.trim() || 'Team Member';
                  const skillCount = Number(emp?.skill_count ?? 0);
                  const verifiedCount = Number(emp?.verified_skill_count ?? 0);

                  return (
                    <div
                      key={emp.employee_id}
                      className="flex flex-col justify-between rounded-3xl border border-[var(--color-border)] bg-[var(--bg-surface)] p-5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar
                              initials={getInitials(emp?.name, emp?.email)}
                              alt={displayName}
                              size="md"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                                {displayName}
                              </p>
                              <p className="truncate text-xs text-[var(--text-secondary)]">
                                {emp?.email || 'No email on file'}
                              </p>
                            </div>
                          </div>
                          <StatusBadge status={emp?.availability_status || 'unknown'} />
                        </div>

                        <div className="mt-4 space-y-2 border-t border-[var(--color-border)] pt-3 text-xs text-[var(--text-secondary)]">
                          <div className="flex items-center gap-2">
                            <Briefcase className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">
                              {emp?.job_role || 'Role not set'}
                              {emp?.department ? ` · ${emp.department}` : ''}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {emp?.weekly_capacity_hours !== null &&
                              emp?.weekly_capacity_hours !== undefined
                                ? `${emp.weekly_capacity_hours} hrs/wk`
                                : 'Capacity not set'}
                              {' · '}
                              {formatExperienceYears(emp?.experience_years)} exp
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]" />
                            <span className="font-medium text-[var(--text-primary)]">
                              {verifiedCount} / {skillCount} skills verified
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-2">
                        <Link
                          to={`/manager/employees/${encodeURIComponent(emp.employee_id)}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-primary)] hover:bg-[var(--color-accent-soft)]"
                        >
                          View Profile &amp; Skills
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
