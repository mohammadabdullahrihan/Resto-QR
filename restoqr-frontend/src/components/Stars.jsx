import { Star } from 'lucide-react';
import { cx } from './ui/cx.js';

/**
 * Read-only stars ("4 of 5"): filled in the warning hue, empty ones an outline. One accessible name for the whole row
 * (`label`), the icons themselves are decorative. Size is a token class, never inline.
 */
export default function Stars({ value, max = 5, label, className, size = 'size-5' }) {
  return (
    <span role="img" aria-label={label} className={cx('inline-flex items-center gap-0.5', className)}>
      {Array.from({ length: max }, (_, i) => (
        <Star key={i} aria-hidden="true" className={cx(size, i < Math.round(value) ? 'fill-warning text-warning' : 'text-border-strong')} />
      ))}
    </span>
  );
}
