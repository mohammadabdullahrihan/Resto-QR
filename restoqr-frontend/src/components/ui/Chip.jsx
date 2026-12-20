import { forwardRef } from 'react';
import { cx } from './cx.js';

/**
 * A filter / category chip: pill, >= 44 px high (48 in StaffLayout); active = brand gradient fill + aria-pressed (a toggle
 * filter). `as` makes it a link or anchor: then pass `aria-pressed={undefined}` and `aria-current` yourself (a link is not a
 * toggle). `count` is a small number after the label, `icon` a lucide icon.
 */
const Chip = forwardRef(function Chip({ as: Tag = 'button', active = false, count, icon: Icon, className, children, ...rest }, ref) {
  return (
    <Tag
      ref={ref}
      {...(Tag === 'button' ? { type: 'button' } : null)}
      aria-pressed={active}
      className={cx(
        'inline-flex min-h-11 staff:min-h-12 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-base font-medium transition-ui active:translate-y-px',
        active ? 'border-transparent bg-gradient-brand text-primary-text shadow-glow' : 'border-border bg-surface text-text shadow-sm hover:border-border-strong hover:bg-surface-2',
        className,
      )}
      {...rest}
    >
      {Icon && <Icon aria-hidden="true" className="size-4" />}
      {children}
      {count != null && <span className={cx('rounded-full px-2 text-caption tabular-nums', active ? 'bg-primary-text text-primary' : 'bg-surface-2 text-text-2')}>{count}</span>}
    </Tag>
  );
});

export default Chip;

/**
 * A horizontally scrolling row of chips that bleeds to the screen edge on phones (it assumes a p-4 page padding; no page-level overflow, no scrollbar).
 * `label` names the group for screen readers. Put <Chip>s (or links) inside.
 */
export function ChipRow({ label, className, children, ...rest }) {
  return (
    <div role="group" aria-label={label} className={cx('-mx-4 flex gap-2 overflow-x-auto px-4 py-1 no-scrollbar md:mx-0 md:flex-wrap md:px-0', className)} {...rest}>
      {children}
    </div>
  );
}
