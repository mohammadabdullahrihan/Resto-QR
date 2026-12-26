import { m, SPRING } from '../motion/index.js';
import { cx } from '../ui/index.js';

/**
 * The hero's card for staff and admin screens: a white ring, a soft stone bezel, a wide soft shadow and the content on its own
 * panel inside (the same build as HeroPhones). `lift` raises it a few pixels on hover (pointer devices only) and presses it a
 * little when tapped; `innerClassName` replaces the panel's default padding (`p-4`); `bare` skips the inner panel so the child (a link, a button) can be the whole panel itself.
 * `elevate` picks the shadow: `lg` for the one card to look at, `soft` (default) for cards in a list.
 */
export default function SoftCard({ as = 'div', lift = false, bare = false, elevate = 'soft', className, innerClassName, children, ...rest }) {
  const Tag = m[as] ?? m.div;
  const liftProps = lift ? { whileHover: { y: -3 }, whileTap: { scale: 0.99 }, transition: SPRING } : null;
  return (
    <Tag
      className={cx('rounded-3xl border-2 border-surface bg-surface-2 p-1.5', elevate === 'lg' ? 'elevate-lg' : 'elevate-soft', className)}
      {...liftProps}
      {...rest}
    >
      {bare ? children : <div className={cx('h-full rounded-2xl bg-surface', innerClassName ?? 'p-4')}>{children}</div>}
    </Tag>
  );
}
