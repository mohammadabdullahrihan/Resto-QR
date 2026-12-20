import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, CheckCircle2, PauseCircle, Plus } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import { Avatar, Badge, Banner, Button, buttonClass, EmptyState, Card, Illustration, StatCard } from '../../components/ui/index.js';
import ResponsiveList from '../admin/ResponsiveList.jsx';
import { errorMessage } from '../../lib/errors.js';
import { formatDay } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useRestaurants } from './api.js';
import RestaurantStatus from './RestaurantStatus.jsx';
import SuspendDialog from './SuspendDialog.jsx';

// S1: every restaurant on the platform. Suspend/reactivate need the server, so they are disabled offline.
export default function SuperHome() {
  const { t } = useTranslation();
  const online = useOnline();
  const query = useRestaurants();
  const [target, setTarget] = useState(null);
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];

  const columns = [
    {
      key: 'name',
      header: t('super.col.name'),
      render: (r) => (
        <div className="flex items-center gap-3 py-2">
          <Avatar name={r.name} />
          <Link to={`/super/restaurants/${r.id}`} className="inline-flex min-h-11 items-center rounded-sm text-primary underline">
            {r.name}
          </Link>
        </div>
      ),
    },
    { key: 'slug', header: t('super.col.slug'), render: (r) => <span dir="ltr">{r.slug}</span> },
    { key: 'plan', header: t('super.col.plan'), render: (r) => <Badge tone="neutral">{t(`super.plan.${r.plan}`, { defaultValue: r.plan })}</Badge> },
    { key: 'status', header: t('super.col.status'), render: (r) => <RestaurantStatus status={r.subscriptionStatus} /> },
    { key: 'createdAt', header: t('super.col.created'), render: (r) => formatDay(r.createdAt) },
  ];

  const actionLabel = (r) => t(r.subscriptionStatus === 'suspended' ? 'super.action.unsuspend' : 'super.action.suspend');
  const rowActions = (r, btn) => (
    <Button {...btn} variant="secondary" disabled={!online} onClick={() => setTarget(r)} aria-label={`${actionLabel(r)}: ${r.name}`}>
      {actionLabel(r)}
    </Button>
  );
  // A phone card: logo tile, name (the link), code, status, plan and the date.
  const restaurantCard = (r) => (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <Avatar name={r.name} size="lg" />
        <div className="min-w-0 flex-1">
          <Link to={`/super/restaurants/${r.id}`} className="inline-flex min-h-11 items-center rounded-sm type-subheading text-primary underline">
            {r.name}
          </Link>
          <p dir="ltr" className="text-sm text-text-2">
            {r.slug}
          </p>
        </div>
      </div>
      <p className="flex flex-wrap items-center gap-2">
        <RestaurantStatus status={r.subscriptionStatus} />
        <Badge tone="neutral">{t(`super.plan.${r.plan}`, { defaultValue: r.plan })}</Badge>
        <span className="text-sm text-text-2">{formatDay(r.createdAt)}</span>
      </p>
    </div>
  );

  const suspended = rows.filter((r) => r.subscriptionStatus === 'suspended').length;
  const more = query.hasNextPage ? '+' : '';

  return (
    <section className="mx-auto max-w-5xl">
      <PageHeader
        icon={Building2}
        title={t('super.list.title')}
        actions={
          <Link to="/super/restaurants/new" className={buttonClass({ size: 'lg' })}>
            <Plus aria-hidden="true" className="size-5" />
            {t('super.list.add')}
          </Link>
        }
      />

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
          {rows.length > 0 && (
            <div className="mb-4 hidden gap-4 sm:grid sm:grid-cols-3">
              <StatCard label={t('super.stats.total')} icon={Building2} tone="brand" value={`${rows.length}${more}`} />
              <StatCard label={t('super.stats.active')} icon={CheckCircle2} tone="success" value={`${rows.length - suspended}${more}`} />
              <StatCard label={t('super.stats.suspended')} icon={PauseCircle} tone="danger" value={`${suspended}${more}`} />
            </div>
          )}
          <ResponsiveList
            caption={t('super.list.tableLabel')}
            columns={columns}
            actionsHeader={t('super.col.actions')}
            actions={rowActions}
            card={restaurantCard}
            rows={rows}
            loading={query.isPending}
            empty={
              <EmptyState
                illustration={<Illustration name="table" />}
                boxed
                title={t('super.list.emptyTitle')}
                body={t('super.list.emptyBody')}
                action={
                  <Link to="/super/restaurants/new" className={buttonClass()}>
                    {t('super.list.add')}
                  </Link>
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
