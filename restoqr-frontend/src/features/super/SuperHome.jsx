import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays, ChevronRight, Phone, Plus } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import { Badge, Banner, Button, buttonClass, Card, Chip, ChipRow, cx, EmptyState, Icon3D, Illustration, LoadingStatus, Skeleton } from '../../components/ui/index.js';
import ResponsiveList from '../admin/ResponsiveList.jsx';
import { InitialsTile } from '../admin/tiles.jsx';
import StatTile from '../../components/staff/StatTile.jsx';
import SuperNav from './SuperNav.jsx';
import { errorMessage } from '../../lib/errors.js';
import { formatDay } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useInquiryCounts, useRestaurants } from './api.js';
import RestaurantStatus from './RestaurantStatus.jsx';
import SuspendDialog from './SuspendDialog.jsx';

// The look of a card's top band, by the restaurant's state (a tint, never the only carrier: the status badge says it too).
const BAND = { active: 'bg-brand-soft', past_due: 'bg-warning-bg', suspended: 'bg-danger-bg' };

// S1: every restaurant on the platform. Suspend/reactivate need the server, so they are disabled offline.
export default function SuperHome() {
  const { t } = useTranslation();
  const online = useOnline();
  const query = useRestaurants();
  const [target, setTarget] = useState(null);
  const [filter, setFilter] = useState('all');
  const unread = useInquiryCounts().data?.new ?? 0;
  const loaded = query.data?.pages.flatMap((p) => p.items) ?? [];
  const rows = filter === 'all' ? loaded : loaded.filter((r) => r.subscriptionStatus === filter);

  const columns = [
    {
      key: 'name',
      header: t('super.col.name'),
      render: (r) => (
        <div className="flex items-center gap-3 py-2">
          <InitialsTile name={r.name} image={r.logo} size="sm" />
          <Link to={`/super/restaurants/${r.id}`} className="inline-flex min-h-11 items-center rounded-sm text-text underline-offset-4 hover:text-primary hover:underline">
            {r.name}
          </Link>
        </div>
      ),
    },
    { key: 'slug', header: t('super.col.slug'), render: (r) => <span dir="ltr">{r.slug}</span> },
    {
      key: 'plan',
      header: t('super.col.plan'),
      render: (r) => (
        <span className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{t(`super.plan.${r.plan}`, { defaultValue: r.plan })}</Badge>
          {r.groupId && <Badge tone="info">{t('super.outlet.group')}</Badge>}
        </span>
      ),
    },
    { key: 'status', header: t('super.col.status'), render: (r) => <RestaurantStatus status={r.subscriptionStatus} /> },
    { key: 'createdAt', header: t('super.col.created'), render: (r) => formatDay(r.createdAt) },
  ];

  const actionLabel = (r) => t(r.subscriptionStatus === 'suspended' ? 'super.action.unsuspend' : 'super.action.suspend');
  const rowActions = (r, btn) => (
    <>
      <Link to={`/super/restaurants/${r.id}`} className={cx(buttonClass({ variant: 'primary', size: btn.size }), btn.className)} aria-label={`${t('super.action.open')}: ${r.name}`}>
        {t('super.action.open')}
      </Link>
      <Button {...btn} variant="secondary" disabled={!online} onClick={() => setTarget(r)} aria-label={`${actionLabel(r)}: ${r.name}`}>
        {actionLabel(r)}
      </Button>
    </>
  );
  // A card: logo (or initials) tile, name (the link) and code, then status, plan, phone and the date it joined.
  const restaurantCard = (r) => (
    <div className="space-y-3">
      <div>
        <div aria-hidden="true" className={cx('-mx-4 -mt-4 h-16 rounded-t-2xl', BAND[r.subscriptionStatus] ?? BAND.active)} />
        <div className="-mt-8 flex items-start gap-3">
          <InitialsTile name={r.name} image={r.logo} size="lg" className="ring-4" />
          <div className="min-w-0 flex-1 pt-10">
            <Link to={`/super/restaurants/${r.id}`} className="inline-flex min-h-11 items-center gap-1 break-words rounded-sm type-subheading text-text underline-offset-4 hover:text-primary hover:underline">
              {r.name}
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-primary" />
            </Link>
            <p dir="ltr" className="text-sm text-text-2">
              {r.slug}
            </p>
          </div>
        </div>
      </div>
      <p className="flex flex-wrap items-center gap-2">
        <RestaurantStatus status={r.subscriptionStatus} />
        <Badge tone="neutral">{t(`super.plan.${r.plan}`, { defaultValue: r.plan })}</Badge>
        {r.groupId && <Badge tone="info">{t('super.outlet.group')}</Badge>}
      </p>
      <div className="space-y-1 rounded-xl bg-surface-2 p-3 text-sm text-text-2">
        {r.phone && (
          <p className="flex items-center gap-2">
            <Phone aria-hidden="true" className="size-4 shrink-0" />
            <span dir="ltr" className="tabular-nums">
              {r.phone}
            </span>
          </p>
        )}
        <p className="flex items-center gap-2">
          <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
          <span>{t('super.card.created', { date: formatDay(r.createdAt) })}</span>
        </p>
      </div>
    </div>
  );

  const count = (status) => loaded.filter((r) => r.subscriptionStatus === status).length;
  const suspended = count('suspended');
  const more = Boolean(query.hasNextPage);
  const plans = ['free', 'qr_basic', 'qr_kitchen'].map((p) => [p, loaded.filter((r) => r.plan === p).length]).filter(([, n]) => n > 0);
  const filters = [['all', loaded.length], ['active', count('active')], ['past_due', count('past_due')], ['suspended', suspended]].filter(([k, n]) => k === 'all' || n > 0);

  return (
    <section className="mx-auto max-w-5xl">
      <SuperNav />
      <div className="mb-6 rounded-3xl bg-brand-soft p-5 md:p-7">
        <div className="flex items-center gap-4 md:gap-6">
          <Icon3D name="kitchen" size="2xl" className="hidden sm:block" />
          <div className="min-w-0 flex-1">
            <PageHeader
              className="mb-0"
              title={t('super.list.title')}
              subtitle={t('super.list.subtitle')}
              actions={
                <Link to="/super/restaurants/new" className={buttonClass({ size: 'lg' })}>
                  <Plus aria-hidden="true" className="size-5" />
                  {t('super.list.add')}
                </Link>
              }
            />
              {plans.length > 0 && (
                <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-text-2">
                  <span>{t('super.plans.label')}</span>
                  {plans.map(([p, n]) => (
                    <Badge key={p} tone="neutral" className="bg-surface px-3 py-1 text-sm">
                      {t(`super.plan.${p}`, { defaultValue: p })} <span className="tabular-nums">{n}</span>
                    </Badge>
                  ))}
                </p>
              )}
          </div>
        </div>
      </div>

      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('offline.needsInternet')}
        </Banner>
      )}

      {query.isError && rows.length === 0 ? (
        <Card role="alert" className="space-y-3 text-center">
          <p className="text-lg font-medium">{t('super.list.errorTitle')}</p>
          <p className="text-text-2">{errorMessage(t, query.error)}</p>
          <Button onClick={() => query.refetch()}>{t('common.retry')}</Button>
        </Card>
      ) : (
        <>
          {query.isError && (
            <Banner
              tone="warning"
              className="mb-4"
              action={
                <Button variant="secondary" onClick={() => query.refetch()}>
                  {t('common.retry')}
                </Button>
              }
            >
              {t('super.list.stale')}
            </Banner>
          )}
          {query.isPending && (
            <LoadingStatus className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-24 w-full rounded-3xl" />
              ))}
            </LoadingStatus>
          )}
          {loaded.length > 0 && (
            <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatTile art="table" label={t('super.stats.total')} value={loaded.length} more={more} />
              <StatTile art="check" label={t('super.stats.active')} value={loaded.length - suspended} more={more} tone="success" />
              <StatTile art="lock" label={t('super.stats.suspended')} value={suspended} more={more} tone={suspended ? 'danger' : undefined} />
              <Link to="/super/inquiries" className="block rounded-3xl" aria-label={`${t('super.stats.messages')}: ${unread}`}>
                <StatTile art="inquiries" label={t('super.stats.messages')} value={unread} tone={unread ? 'danger' : undefined} />
              </Link>
            </div>
          )}
          {filters.length > 2 && (
            <ChipRow label={t('super.filter.label')} className="mb-4">
              {filters.map(([k, n]) => (
                <Chip key={k} active={filter === k} count={n} onClick={() => setFilter(k)}>
                  {k === 'all' ? t('super.filter.all') : t(`super.status.${k}`)}
                </Chip>
              ))}
            </ChipRow>
          )}
          <ResponsiveList
            caption={t('super.list.tableLabel')}
            columns={columns}
            actionsHeader={t('super.col.actions')}
            actions={rowActions}
            card={restaurantCard}
            cardsOnly
            rows={rows}
            loading={query.isPending}
            empty={
              <EmptyState
                illustration={<Illustration name="table" />}
                boxed
                title={loaded.length ? t('super.list.noMatch') : t('super.list.emptyTitle')}
                body={loaded.length ? undefined : t('super.list.emptyBody')}
                action={
                  loaded.length ? undefined : (
                    <Link to="/super/restaurants/new" className={buttonClass()}>
                      {t('super.list.add')}
                    </Link>
                  )
                }
              />
            }
          />
          {query.hasNextPage && (
            <div className="mt-4 text-center">
              <Button variant="secondary" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
                {t('common.moreItems')}
              </Button>
            </div>
          )}
        </>
      )}

      <SuspendDialog restaurant={target} onClose={() => setTarget(null)} />
    </section>
  );
}
