import { useTranslation } from 'react-i18next';
import { cx } from './cx.js';

/** A placeholder block the size of the thing it stands for (03 §7.11): no spinner-only pages. rounded-xl unless `className` brings its own `rounded-*`. */
export default function Skeleton({ className }) {
  return <div aria-hidden="true" className={cx('bg-skeleton animate-shimmer', !className?.includes('rounded') && 'rounded-xl', className)} />;
}

/** A polite "loading" announcement wrapped around skeleton blocks (the blocks themselves are aria-hidden). */
export function LoadingStatus({ children, className }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{t('common.loading')}</span>
      {children}
    </div>
  );
}

export function SkeletonList({ rows = 4, rowClassName = 'h-16' }) {
  return (
    <LoadingStatus className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={cx('w-full', rowClassName)} />
      ))}
    </LoadingStatus>
  );
}
