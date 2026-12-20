/**
 * Accent tones shared by IconTile, StatCard, Badge and Avatar. Full class names (never built from the key) so Tailwind sees
 * them. Every pair is a contrast-checked token pair (scripts/check-contrast.mjs), light and dark.
 */
export const TONES = {
  brand: 'bg-brand-soft-2 text-brand-soft-fg',
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  info: 'bg-info-bg text-info',
  violet: 'bg-status-preparing-bg text-status-preparing-fg',
  teal: 'bg-status-paid-bg text-status-paid-fg',
  neutral: 'bg-surface-2 text-text-2',
};

export const TONE_NAMES = Object.keys(TONES);
