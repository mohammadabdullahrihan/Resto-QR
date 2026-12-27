import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { formatTaka } from '../../../lib/money.js';
import { errorMessage } from '../../../lib/errors.js';
import { Banner, Button, Icon3D, Skeleton, cx } from '../../../components/ui/index.js';
import CountUp from '../../../components/staff/CountUp.jsx';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Stagger, StaggerItem } from '../../../components/motion/index.js';
import { IconBadge } from '../tiles.jsx';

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

// Count-up figures. The formatters live out here so their identity never changes (a re-render must not restart a count).
const plainCount = String;
const plusCount = (n) => `${n}+`;
const signedTaka = (p) => `${p < 0 ? '\u2212' : ''}${formatTaka(Math.abs(p))}`;

/** A whole number that counts up; `more` adds the "+" of a list the server cut short. */
export function Count({ value, more = false }) {
  return <CountUp className="tabular-nums" value={value} format={more ? plusCount : plainCount} />;
}

/** Integer paisa that counts up in whole taka and ends on the exact amount (same text as <Money>). */
export function MoneyCount({ paisa }) {
  return <CountUp className="tabular-nums" value={paisa} format={formatTaka} step={100} />;
}

/** Same for a net figure that can be negative (red when it is). */
export function SignedCount({ paisa }) {
  return <CountUp className={cx('tabular-nums', paisa < 0 && 'text-danger')} value={paisa} format={signedTaka} step={100} />;
}

/**
 * Headline numbers: soft cards (white ring, stone bezel, soft shadow) that rise in one after another. Pass the grid columns in
 * `className`. Used by the dashboard and the reports.
 */
export function KpiGrid({ children, className }) {
  return (
    <Stagger inView={false} gap={0.07} className={cx('grid gap-3', className)}>
      {children}
    </Stagger>
  );
}

const KPI_VALUE = {
  lead: 'type-stat-lg',
  md: 'text-xl font-bold sm:text-2xl',
  sm: 'text-xl font-bold',
};

/**
 * One figure in a KpiGrid: a small grey label over the value, on its own soft card. `to` makes the whole card a link (it lifts on
 * hover, with a chevron); `loading` shows a skeleton of the figure's height; `failed` shows a dash with spoken text; `emphasis`
 * colours the value (something needs attention). `size="lead"` is the screen's answer figure; with `inline` it sits beside its
 * label on a phone (one card per row). `art` puts a 3D icon (public/brand/3d) before the label; `icon` (+ `tone`) puts a soft icon tile instead.
 */
export function Kpi({ label, children, hint, icon, art, tone = 'brand', size = 'md', inline = false, to, loading = false, failed = false, emphasis = false, className }) {
  const { t } = useTranslation();
  const lead = size === 'lead';
  const Panel = to ? Link : 'div';
  return (
    <StaggerItem className={className}>
      <SoftCard bare lift={Boolean(to)} className="h-full">
        <Panel
          data-testid="kpi"
          {...(to ? { to } : null)}
          className={cx(
            'flex h-full rounded-2xl bg-surface',
            lead && inline && 'flex-row items-center justify-between gap-3 p-4 sm:flex-col sm:items-stretch sm:justify-start sm:gap-2 sm:p-5',
            lead && !inline && 'flex-col gap-2 p-4 sm:p-5',
            !lead && inline && 'flex-row items-center justify-between gap-3 p-4 sm:flex-col sm:items-stretch sm:justify-start sm:gap-1 sm:p-4',
            !lead && !inline && 'flex-col gap-1 p-3 sm:p-4',
            to && 'transition-ui hover:bg-surface-2',
          )}
        >
          <span className="flex min-w-0 items-center gap-2 text-sm text-text-2">
            {art ? <Icon3D name={art} size={lead ? 'lg' : 'md'} /> : (icon && <IconBadge icon={icon} tone={tone} size="sm" />)}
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
        </Panel>
      </SoftCard>
    </StaggerItem>
  );
}
