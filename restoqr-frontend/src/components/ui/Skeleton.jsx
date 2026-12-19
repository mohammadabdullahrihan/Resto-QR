import { cx } from './cx.js';

/** A placeholder block the size of the thing it stands for (03 §7.11): no spinner-only pages. */
export default function Skeleton({ className }) {
  return <div aria-hidden="true" className={cx('rounded-md bg-surface-2 animate-shimmer', className)} />;
}

export function SkeletonList({ rows = 4, rowClassName = 'h-16' }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={cx('w-full', rowClassName)} />
      ))}
    </div>
  );
}
