const PRIORITY_STYLES = {
  high: 'bg-[var(--status-error-bg)] text-[var(--status-error-text)] border-[var(--status-error-border)]',
  critical: 'bg-[#991B1B] text-white border-[#7F1D1D]',
  medium:
    'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
  low: 'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
};

/**
 * Priority badge pill using restrained semantic status tones.
 */
export function PriorityBadge({ priority, className = '' }) {
  const key = String(priority || '').trim().toLowerCase();
  const style =
    PRIORITY_STYLES[key] ||
    'bg-[var(--bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)]';

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${style} ${className}`}
    >
      {priority}
    </span>
  );
}
