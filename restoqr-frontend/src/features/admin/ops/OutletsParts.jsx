import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Skeleton, LoadingStatus, Badge, Button, buttonClass, cx, Icon3D } from '../../../components/ui/index.js';
import { EASE, m, Stagger, StaggerItem } from '../../../components/motion/index.js';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Count, MoneyCount, QueryError, SignedCount, SignedMoney } from './parts.jsx';
import { InitialsTile } from '../tiles.jsx';
import { formatTaka } from '../../../lib/money.js';
import { dayLabel } from './helpers.js';
import { CONTACT } from '../../marketing/site.js';
import { barPercent, canSwitchTo, largestNet, PERIODS, rankOutlets, shareOfTotal, todayOf } from './outletHelpers.js';

/** Today, 7 days, 30 days: one radio group (the native radios give the arrow keys), drawn as a segmented switch. */
export function PeriodSwitch({ value, onChange }) {
  const { t } = useTranslation();
  const name = useId();
  return (
    <div role="radiogroup" aria-label={t('ops.outlets.combined.periodLabel')} className="flex w-full rounded-xl bg-surface-2 p-1 sm:inline-flex sm:w-auto">
      {PERIODS.map((p) => (
        <label key={p} className="relative flex-1 cursor-pointer sm:flex-none">
          <input type="radio" name={name} value={p} checked={value === p} onChange={() => onChange(p)} className="peer sr-only" />
          <span className="flex min-h-11 items-center justify-center whitespace-nowrap rounded-lg px-4 text-base font-medium text-text-2 transition-ui hover:text-text peer-checked:bg-surface peer-checked:text-text peer-checked:elevate-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus">
            {t(`ops.reports.range.${p}`)}
          </span>
        </label>
      ))}
    </div>
  );
}

/** A flat bar: an exact width (a percent attribute, so no inline style) drawn in the brand colour over a quiet track. Decorative; the figures are text. */
function ShareBar({ percent }) {
  return (
    <svg aria-hidden="true" focusable="false" className="h-2 w-full">
      <rect width="100%" height="100%" rx="4" className="fill-surface-2" />
      <m.rect height="100%" rx="4" className="fill-primary" initial={{ width: '0%' }} animate={{ width: `${percent}%` }} transition={{ duration: 0.7, ease: EASE, delay: 0.15 }} />
    </svg>
  );
}

const rangeText = (t, from, to) => (from === to ? dayLabel(from) : t('ops.outlets.combined.range', { from: dayLabel(from), to: dayLabel(to) }));

/** One ranked row: the outlet, its net sales large, a bar relative to the best outlet, and the orders and share under it. */
function RankRow({ rank, outlet, largest, total, current }) {
  const { t } = useTranslation();
  const share = shareOfTotal(outlet.net, total);
  return (
    <li className="py-4">
      <div className="flex items-baseline gap-3">
        <span aria-hidden="true" className="w-5 shrink-0 text-text-3 type-label tabular-nums">
          {rank}
        </span>
        <p className="min-w-0 flex-1 break-words type-subheading text-text">
          {outlet.name}
          {current && <span className="ml-2 align-middle text-caption font-medium text-brand-soft-fg">{t('ops.outlets.cards.current')}</span>}
        </p>
        <p className="shrink-0 type-heading tabular-nums">
          <SignedMoney paisa={outlet.net} />
        </p>
      </div>
      <div className="mt-2 pl-8">
        <ShareBar percent={barPercent(outlet.net, largest)} />
        <p className="mt-1 text-sm text-text-2 tabular-nums">
          {t('ops.outlets.combined.ordersCount', { count: outlet.orders })}
          {share !== null && <> · {t('ops.outlets.combined.share', { percent: share })}</>}
        </p>
      </div>
    </li>
  );
}

/**
 * The group's sales: the period switch, the net figure as the hero of the screen, orders / refunds / average beside it, and every
 * outlet ranked with a bar. All figures are the server's (`GET /outlets/report`).
 */
export function CombinedSales({ period, onPeriod, query, currentId }) {
  const { t } = useTranslation();
  const data = query.data;
  const outlets = rankOutlets(data?.outlets);
  const largest = largestNet(outlets);
  const quiet = data && data.totals.orders === 0 && data.totals.refunds === 0;

  return (
    <SoftCard elevate="lg" innerClassName="p-5 md:p-7" aria-labelledby="outlets-combined">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h2 id="outlets-combined" className="type-subheading text-text">
            {t('ops.outlets.combined.title')}
          </h2>
          <p className="type-meta">{data ? rangeText(t, data.from, data.to) : '\u00a0'}</p>
        </div>
        <PeriodSwitch value={period} onChange={onPeriod} />
      </div>

      {query.isError && <QueryError className="mt-4" error={query.error} onRetry={() => query.refetch()} />}

      {query.isPending && (
        <LoadingStatus className="mt-6 space-y-4">
          <Skeleton className="h-12 w-56" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-24 w-full" />
        </LoadingStatus>
      )}

      {data && (
        <>
          <div className="mt-6">
            <p className="type-meta">{t('ops.outlets.combined.net')}</p>
            <p className="type-display text-text">
              <SignedCount paisa={data.totals.net} />
            </p>
          </div>

          <dl className="mt-5 grid grid-cols-3 divide-x divide-border-soft border-t border-border-soft pt-4">
            <div className="min-w-0 pr-3">
              <dt className="text-sm text-text-2">{t('ops.outlets.combined.orders')}</dt>
              <dd className="type-heading tabular-nums text-text">
                <Count value={data.totals.orders} />
              </dd>
            </div>
            <div className="min-w-0 px-3 sm:px-5">
              <dt className="text-sm text-text-2">{t('ops.outlets.combined.refunds')}</dt>
              <dd className="type-heading tabular-nums text-text">
                <MoneyCount paisa={data.totals.refunds} />
              </dd>
            </div>
            <div className="min-w-0 pl-3 sm:pl-5">
              <dt className="text-sm text-text-2">{t('ops.outlets.combined.average')}</dt>
              <dd className="type-heading tabular-nums text-text">{data.totals.orders > 0 ? formatTaka(data.totals.averageOrder) : <span className="text-text-3">{'\u2014'}</span>}</dd>
            </div>
          </dl>

          {quiet ? (
            <p className="surface-flat mt-5 border-dashed p-5 text-center text-text-2">{t('ops.outlets.combined.empty')}</p>
          ) : (
            <ol aria-label={t('ops.outlets.combined.rankLabel')} className="mt-3 divide-y divide-border-soft border-t border-border-soft">
              {outlets.map((o, i) => (
                <RankRow key={o.id} rank={i + 1} outlet={o} largest={largest} total={data.totals.net} current={o.id === currentId} />
              ))}
            </ol>
          )}
        </>
      )}
    </SoftCard>
  );
}

/** A small caption over a figure, for the "today" block of an outlet card. */
function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-text-2">{label}</dt>
      <dd className="type-heading tabular-nums text-text">{children}</dd>
    </div>
  );
}

/**
 * One outlet: who it is, whether it is where you are now, today's numbers and the two things you can do with it. The current outlet has
 * neither action (you cannot switch to, or copy from, the place you are in) and a soft brand ground.
 */
export function OutletCard({ outlet, overview, busy, switchingId, online, onSwitch, onCopy }) {
  const { t } = useTranslation();
  const today = todayOf(overview.data, outlet.id);
  const failed = overview.isError;
  const loading = overview.isPending;
  const switchable = canSwitchTo(outlet);
  const status = outlet.subscriptionStatus;

  return (
    <StaggerItem>
      <SoftCard bare elevate="soft" className="h-full" data-testid="outlet-card" data-current={outlet.isCurrent || undefined}>
        <div className={cx('flex h-full flex-col gap-5 rounded-2xl p-4 md:p-5', outlet.isCurrent ? 'bg-brand-soft' : 'bg-surface')}>
          <div className="flex items-center gap-3">
            <InitialsTile name={outlet.name} size="md" />
            <div className="min-w-0 flex-1">
              <h3 className="break-words type-subheading text-text">{outlet.name}</h3>
              <p dir="ltr" className="truncate text-sm text-text-2">
                {outlet.slug}
              </p>
            </div>
            {outlet.isCurrent && (
              <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-brand-soft-fg">
                <Icon3D name="check" size="sm" />
                {t('ops.outlets.cards.current')}
              </span>
            )}
            {!outlet.isCurrent && status === 'suspended' && <Badge tone="danger">{t('ops.outlets.cards.suspended')}</Badge>}
            {!outlet.isCurrent && status === 'past_due' && <Badge tone="warning">{t('ops.outlets.cards.pastDue')}</Badge>}
          </div>

          <div>
            <p className="type-meta">{t('ops.outlets.cards.net')}</p>
            <div className="type-stat text-text">
              {today ? <SignedMoney paisa={today.net} /> : loading ? (<Skeleton className="h-10 w-32" />) : <span className="text-text-3">{'\u2014'}</span>}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 border-t border-border-soft pt-4">
            <Fact label={t('ops.outlets.cards.orders')}>{today ? <Count value={today.orders} /> : loading ? (<Skeleton className="h-8 w-12" />) : '\u2014'}</Fact>
            <Fact label={t('ops.outlets.cards.openTables')}>{today ? <Count value={today.openTables} /> : loading ? (<Skeleton className="h-8 w-12" />) : '\u2014'}</Fact>
          </dl>
          {failed && <p className="text-sm text-text-2">{t('ops.outlets.cards.todayFailed')}</p>}

          {outlet.isCurrent ? (
            <p className="mt-auto text-sm text-brand-soft-fg">{t('ops.outlets.cards.here')}</p>
          ) : (
            <div className="mt-auto grid gap-2 sm:flex sm:flex-wrap">
              {switchable && (
                <Button
                  variant="soft"
                  className="w-full sm:w-auto"
                  loading={busy && switchingId === outlet.id}
                  disabled={!online || (busy && switchingId !== outlet.id)}
                  onClick={() => onSwitch(outlet)}
                  aria-label={t('ops.outlets.cards.switchLabel', { name: outlet.name })}
                >
                  {t('ops.outlets.cards.switch')}
                </Button>
              )}
              <Button variant="secondary" className="w-full sm:w-auto" disabled={!online || busy} onClick={() => onCopy(outlet)} aria-label={t('ops.outlets.cards.copyLabel', { name: outlet.name })}>
                {t('ops.outlets.cards.copy')}
              </Button>
            </div>
          )}
        </div>
      </SoftCard>
    </StaggerItem>
  );
}

/** The grid of outlet cards (they rise in one after another, like the dashboard's figures). */
export function OutletCards({ outlets, ...rest }) {
  return (
    <Stagger inView={false} gap={0.07} className="grid gap-4 md:grid-cols-2">
      {outlets.map((o) => (
        <OutletCard key={o.id} outlet={o} {...rest} />
      ))}
    </Stagger>
  );
}

const GAINS = [
  ['login', 'lock'],
  ['switch', 'dashboard'],
  ['sales', 'report'],
  ['menu', 'menu'],
];

/** The page for a restaurant with a single outlet: what a group would give it. */
export function GroupExplainer() {
  const { t } = useTranslation();
  return (
    <SoftCard elevate="lg" innerClassName="p-5 md:p-7" aria-labelledby="outlets-single">
      <h2 id="outlets-single" className="type-heading text-text">
        {t('ops.outlets.single.title')}
      </h2>
      <p className="mt-1 w-readable text-text-2">{t('ops.outlets.single.body')}</p>
      <ul className="mt-6 grid gap-x-8 gap-y-6 md:grid-cols-2">
        {GAINS.map(([key, art]) => (
          <li key={key} className="flex items-start gap-4">
            <Icon3D name={art} size="xl" />
            <div className="min-w-0">
              <p className="type-subheading text-text">{t(`ops.outlets.single.${key}.title`)}</p>
              <p className="text-text-2">{t(`ops.outlets.single.${key}.body`)}</p>
            </div>
          </li>
        ))}
      </ul>
    </SoftCard>
  );
}

/**
 * Adding an outlet is not self-service: this says what it costs and opens WhatsApp (or a call) to the team, who add it by hand.
 * It must not link to /contact: a signed-in user is sent from every public page to their dashboard (PublicGate). Without
 * VITE_CONTACT_PHONE there is no button, only the words.
 */
export function AddOutletCard() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="outlets-add" className="rounded-3xl bg-brand-soft p-5 md:p-7">
      <div className="flex flex-col gap-5 md:flex-row md:items-center md:gap-8">
        <Icon3D name="tag" size="2xl" />
        <div className="min-w-0 flex-1">
          <h2 id="outlets-add" className="type-heading text-text">
            {t('ops.outlets.add.title')}
          </h2>
          <p className="mt-1 w-readable text-text-2">{t('ops.outlets.add.body')}</p>
        </div>
        <div className="flex flex-col gap-3 md:items-end">
          <p className="flex items-baseline gap-2 md:flex-col md:items-end md:gap-0">
            <span className="type-stat text-text">{t('ops.outlets.add.price')}</span>
            <span className="text-sm text-text-2">{t('ops.outlets.add.unit')}</span>
          </p>
          {CONTACT && (
            <div className="flex flex-col gap-2 sm:flex-row md:justify-end">
              <a
                href={`https://wa.me/${CONTACT}?text=${encodeURIComponent(t('ops.outlets.add.message'))}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass({ size: 'lg', className: 'w-full md:w-auto' })}
              >
                {t('ops.outlets.add.cta')}
              </a>
              <a href={`tel:+${CONTACT}`} className={buttonClass({ variant: 'secondary', size: 'lg', className: 'w-full md:w-auto' })}>
                {t('ops.outlets.add.call')}
              </a>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Loading: the hero card, then two outlet cards, in their final sizes. */
export function OutletsSkeleton() {
  return (
    <LoadingStatus className="space-y-6">
      <Skeleton className="h-96 w-full rounded-3xl" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-72 w-full rounded-3xl" />
        <Skeleton className="h-72 w-full rounded-3xl" />
      </div>
      <Skeleton className="h-40 w-full rounded-3xl" />
    </LoadingStatus>
  );
}
