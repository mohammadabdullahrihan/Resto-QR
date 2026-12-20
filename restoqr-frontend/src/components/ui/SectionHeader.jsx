import { cx } from './cx.js';

/**
 * A section title with an optional action on the right (a "See all" link, a button). `as` sets the heading level (h2 by
 * default); `subtitle` is one muted line. Wraps on phones so a long action never overflows.
 */
export default function SectionHeader({ title, subtitle, action, as: Heading = 'h2', className }) {
  return (
    <div className={cx('mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2', className)}>
      <div className="min-w-0">
        <Heading className="type-heading text-text">{title}</Heading>
        {subtitle && <p className="type-meta">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}
