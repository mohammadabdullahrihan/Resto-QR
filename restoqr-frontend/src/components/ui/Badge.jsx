import { cx } from './cx.js';
import { TONES } from './tones.js';

/**
 * A small soft pill for counts and short facts ("New", "3", "Sold out"). `tone`: brand | success | warning | danger | info |
 * violet | teal | neutral. `dot` adds the leading dot, `icon` a lucide icon. For ORDER status use StatusChip. Colour is
 * never the only carrier: always pass a label.
 */
export default function Badge({ tone = 'neutral', dot = false, icon: Icon, className, children }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2 text-caption font-medium ring-1 ring-inset ring-current/15', TONES[tone], className)}>
      {dot && <span aria-hidden="true" className="size-2 rounded-full bg-current" />}
      {Icon && <Icon aria-hidden="true" className="size-3" />}
      {children}
    </span>
  );
}
