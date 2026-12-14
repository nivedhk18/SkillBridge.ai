const SIZE_MAP = {
  xs: 'h-7 w-7 text-xs',
  sm: 'h-8 w-8 text-xs',
  md: 'h-9 w-9 text-sm',
  lg: 'h-11 w-11 text-base',
  xl: 'h-14 w-14 text-lg',
};

/**
 * User avatar displaying an image or forest-green initials badge.
 */
export function Avatar({
  src,
  alt = 'User avatar',
  initials = 'SB',
  size = 'md',
  colorClass = 'bg-[var(--color-primary)] text-white',
  className = '',
}) {
  const sizeClass = SIZE_MAP[size] || SIZE_MAP.md;

  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        className={`${sizeClass} rounded-full object-cover ring-1 ring-[var(--color-border)] shrink-0 ${className}`}
      />
    );
  }

  return (
    <span
      aria-label={alt}
      className={`${sizeClass} ${colorClass} inline-flex items-center justify-center rounded-full font-semibold tracking-tight shrink-0 select-none ${className}`}
    >
      {initials}
    </span>
  );
}
