const VARIANT_CLASSES = {
  primary:
    'bg-[var(--color-primary)] text-white border border-transparent hover:bg-[var(--color-primary-hover)]',
  accent:
    'bg-[var(--color-accent)] text-[var(--color-primary)] border border-transparent hover:bg-[var(--color-accent-hover)]',
  secondary:
    'bg-[var(--bg-surface)] text-[var(--color-text)] border border-[var(--color-border)] hover:bg-[var(--bg-subtle)] hover:border-[var(--color-border-strong)]',
  tertiary:
    'bg-transparent text-[var(--color-primary)] border border-transparent hover:bg-[var(--color-accent-soft)]',
};

const SIZE_CLASSES = {
  sm: 'h-8 px-3.5 text-xs',
  md: 'h-10 px-4.5 text-sm',
  lg: 'h-11 px-5.5 text-sm',
};

/**
 * Standardized button supporting primary, accent, secondary, and tertiary variants.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  type = 'button',
  className = '',
  children,
  ...props
}) {
  const variantClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary;
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${variantClass} ${sizeClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
