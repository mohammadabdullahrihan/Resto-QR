import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { formatTaka } from '../../../lib/money.js';
import { errorMessage } from '../../../lib/errors.js';
import { Banner, Button, Skeleton, cx } from '../../../components/ui/index.js';

/** Recoverable error (02 §2.4): inline banner with Retry; whatever was on screen stays. */
export function QueryError({ error, onRetry, className }) {
  const { t } = useTranslation();
  return (
    <Banner
      tone="danger"
      className={className}
      action={
        onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            {t('common.retry')}
          </Button>
        )
      }
    >
      {errorMessage(t, error)}
    </Banner>
  );
}

/** A net figure can be negative (a day with more refunds than sales); <Money> only takes 0 or more. */
export function SignedMoney({ paisa, className }) {
  const negative = paisa < 0;
  return (
    <span className={cx('tabular-nums', negative && 'text-danger', className)}>
      {negative ? '\u2212' : ''}
      {formatTaka(Math.abs(paisa))}
    </span>
  );
}

/** "Load more" under a cursor-paginated list. */
export function LoadMore({ query }) {
  const { t } = useTranslation();
  if (!query.hasNextPage) return null;
  return (
    <div className="mt-4 flex justify-center">
      <Button variant="secondary" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
        {t('common.moreItems')}
      </Button>
    </div>
  );
}

/**
 * Headline numbers (app-screens §5): ONE container split by 1px rules, never a card per figure. The 1px gap shows the
 * container's own colour between the cells; pass the grid columns in `className`.
 */
export function KpiGrid({ children, className }) {
  return <div className={cx('grid gap-px overflow-hidden rounded-xl border border-border-soft bg-border-soft', className)}>{children}</div>;
}

const KPI_VALUE = {
  lead: 'text-3xl font-medium sm:text-4xl',
  md: 'text-xl font-medium sm:text-2xl',
  sm: 'text-xl font-medium',
};

/**
 * One figure in a KpiGrid: a small grey label over the value. `to` makes the whole cell a link (with a chevron); `loading`
 * shows a skeleton of the figure's height; `failed` shows a dash with spoken text; `emphasis` colours the value (something
 * needs attention). `size="lead"` is the screen's answer figure; with `inline` it sits beside its label on a phone (one cell per row).
 */
export function Kpi({ label, children, hint, size = 'md', inline = false, to, loading = false, failed = false, emphasis = false, className }) {
  const { t } = useTranslation();
  const Tag = to ? Link : 'div';
  const lead = size === 'lead';
  return (
    <Tag
      data-testid="kpi"
      {...(to ? { to } : null)}
      className={cx(
        'flex bg-surface',
        lead && inline && 'flex-row items-center justify-between gap-3 p-4 sm:flex-col sm:items-stretch sm:justify-start sm:gap-2 sm:p-5',
        lead && !inline && 'flex-col gap-2 p-4 sm:p-5',
        !lead && 'flex-col gap-1 p-3 sm:p-4',
        to && 'transition-ui hover:bg-surface-2',
        className,
      )}
    >
      <span className="flex min-w-0 items-center gap-2 text-sm text-text-2">
        <span className="min-w-0 flex-1">{label}</span>
        {to && !lead && <ChevronRight aria-hidden="true" className="size-4 shrink-0" />}
      </span>
      <span className="flex items-center justify-between gap-2">
        {loading ? (
          <Skeleton className={lead ? 'h-10 w-16' : 'h-8 w-24'} />
        ) : (
          <span className={cx('tabular-nums', KPI_VALUE[size], emphasis ? 'text-warning' : 'text-text')}>
            {failed ? (
              <>
                <span aria-hidden="true">{'\u2014'}</span>
                <span className="sr-only">{t('ops.dashboard.unavailable')}</span>
              </>
            ) : (
              children
            )}
          </span>
        )}
        {to && lead && <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-text-3" />}
      </span>
      {hint && <span className="text-caption text-text-2">{hint}</span>}
    </Tag>
  );
}
