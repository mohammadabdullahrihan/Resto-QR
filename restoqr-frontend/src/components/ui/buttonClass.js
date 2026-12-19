import { cx } from './cx.js';

const BASE =
  'inline-flex select-none items-center justify-center gap-2 rounded-md font-medium transition-colors duration-fast ease-standard active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50';
const VARIANTS = {
  primary: 'bg-primary text-primary-text hover:bg-primary-hover',
  secondary: 'border border-border-strong bg-surface text-text hover:bg-surface-2',
  ghost: 'text-text-2 hover:bg-surface-2',
  danger: 'bg-danger text-danger-contrast hover:opacity-90',
};
const SIZES = { md: 'h-11 staff:h-12 px-4 text-base', lg: 'h-12 px-5 text-lg', kds: 'h-16 px-6 text-kds' };
const ICON_SIZES = { md: 'size-11 staff:size-12', lg: 'size-12', kds: 'size-16' };

/** The class string, so a router <Link> can look exactly like a button. */
export const buttonClass = ({ variant = 'primary', size = 'md', icon = false, className } = {}) =>
  cx(BASE, VARIANTS[variant], icon ? ICON_SIZES[size] : SIZES[size], className);
