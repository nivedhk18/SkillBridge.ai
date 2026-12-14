import { Briefcase, ShieldCheck, UserCheck } from 'lucide-react';
import { ROLES } from '../../data/navigation';

const DEV_ROLE_ITEMS = [
  {
    id: ROLES.ADMIN,
    label: 'Admin',
    sampleIdentifier: 'admin@skillbridge.ai',
    icon: ShieldCheck,
  },
  {
    id: ROLES.MANAGER,
    label: 'Manager',
    sampleIdentifier: 'john.smith@skillbridge.ai',
    icon: Briefcase,
  },
  {
    id: ROLES.EMPLOYEE,
    label: 'Employee',
    sampleIdentifier: 'john.doe@skillbridge.ai',
    icon: UserCheck,
  },
];

/**
 * Development-only role selector for testing Admin, Manager, and Employee portals.
 */
export function DevRoleSwitcher({ selectedRole, onSelectRole }) {
  return (
    <div className="rounded-[6px] border border-[var(--color-border)] bg-[var(--bg-canvas)] p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider text-[var(--color-text-secondary)] uppercase">
          Development Role Access
        </span>
        <span className="rounded-[4px] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-info-text)]">
          DEV ONLY
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Development role">
        {DEV_ROLE_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = selectedRole === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelectRole(item.id, item.sampleIdentifier)}
              className={`flex items-center justify-center gap-1.5 rounded-[5px] border px-2.5 py-1.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] ${
                active
                  ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white'
                  : 'border-[var(--color-border)] bg-[var(--bg-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
