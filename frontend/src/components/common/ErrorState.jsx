import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button';

/**
 * Error state panel for failed data fetches or validation faults.
 */
export function ErrorState({
  title = 'Unable to load records',
  message = 'An unexpected error occurred while loading this section.',
  onRetry,
  className = '',
}) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center rounded-2xl border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-6 py-8 text-center ${className}`}
    >
      <AlertTriangle className="mb-2.5 h-6 w-6 text-[var(--status-error-text)]" aria-hidden="true" />
      <h3 className="text-sm font-bold text-[var(--status-error-text)]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[var(--status-error-text)]/90">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Retry</span>
        </Button>
      )}
    </div>
  );
}
