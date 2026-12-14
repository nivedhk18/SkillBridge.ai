const STATUS_STYLES = {
  'in progress': {
    container:
      'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)]',
    dot: 'bg-[#244A32]',
  },
  in_progress: {
    container:
      'bg-[var(--status-info-bg)] text-[var(--status-info-text)] border-[var(--status-info-border)]',
    dot: 'bg-[#244A32]',
  },
  pending: {
    container:
      'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
    dot: 'bg-[#CA8A04]',
  },
  completed: {
    container:
      'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
    dot: 'bg-[#1E5631]',
  },
  available: {
    container:
      'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
    dot: 'bg-[#1E5631]',
  },
  active: {
    container:
      'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
    dot: 'bg-[#1E5631]',
  },
  busy: {
    container:
      'bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
    dot: 'bg-[#CA8A04]',
  },
  inactive: {
    container:
      'bg-[var(--status-error-bg)] text-[var(--status-error-text)] border-[var(--status-error-border)]',
    dot: 'bg-[#DC2626]',
  },
  overdue: {
    container:
      'bg-[var(--status-error-bg)] text-[var(--status-error-text)] border-[var(--status-error-border)]',
    dot: 'bg-[#DC2626]',
  },
  'not started': {
    container:
      'bg-[var(--bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)]',
    dot: 'bg-[#747A72]',
  },
  optimal: {
    container:
      'bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
    dot: 'bg-[#1E5631]',
  },
};

const DEFAULT_STYLE = {
  container:
    'bg-[var(--bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)]',
  dot: 'bg-[#747A72]',
};

/**
 * Semantic status pill with soft green, amber, red, or neutral tones.
 */
export function StatusBadge({ status, showDot = true, className = '' }) {
  const key = String(status || '').trim().toLowerCase();
  const style = STATUS_STYLES[key] || DEFAULT_STYLE;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${style.container} ${className}`}
    >
      {showDot && (
        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      )}
      <span>{status}</span>
    </span>
  );
}
