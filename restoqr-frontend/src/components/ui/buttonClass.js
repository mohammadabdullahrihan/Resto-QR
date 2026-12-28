import { cx } from './cx.js';

const BASE = 'ui-btn';
// Gradient fill + warm glow for primary: white text on every stop is >= 5.18 (dark: dark text on light orange, >= 7.7). See index.css.
const VARIANTS = { primary: 'ui-btn-primary', secondary: 'ui-btn-secondary', soft: 'ui-btn-soft', ghost: 'ui-btn-ghost', danger: 'ui-btn-danger', bkash: 'ui-btn-bkash', nagad: 'ui-btn-nagad' };
const SIZES = { md: 'h-11 staff:h-12 rounded-lg px-4 text-base', lg: 'h-12 rounded-xl px-5 text-lg', kds: 'h-16 rounded-xl px-6 text-kds' };
const ICON_SIZES = { md: 'size-11 staff:size-12 rounded-lg', lg: 'size-12 rounded-xl', kds: 'size-16 rounded-xl' };

/** The class string, so a router <Link> can look exactly like a button. Variants: primary | secondary | soft | ghost | danger (and bkash | nagad, the payment wallets' colours, D68). */
export const buttonClass = ({ variant = 'primary', size = 'md', icon = false, className } = {}) =>
  cx(BASE, VARIANTS[variant], icon ? ICON_SIZES[size] : SIZES[size], className);
