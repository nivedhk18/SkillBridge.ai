/**
 * Joins truthy class name strings into a single space-delimited class list.
 */
export function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}

/**
 * Formats a numeric percentage with bounds clamping.
 */
export function formatPercent(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return '0%';
  return `${Math.max(0, Math.min(100, Math.round(num)))}%`;
}
