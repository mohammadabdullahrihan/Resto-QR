import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import { Banner, Button, buttonClass, DataTable, EmptyState, Card } from '../../components/ui/index.js';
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
        <Link to={`/super/restaurants/${r.id}`} className="inline-flex min-h-11 items-center rounded-sm text-primary underline">
          {r.name}
        </Link>
      ),
    },
    { key: 'slug', header: t('super.col.slug'), render: (r) => <span dir="ltr">{r.slug}</span> },
    { key: 'plan', header: t('super.col.plan'), render: (r) => t(`super.plan.${r.plan}`, { defaultValue: r.plan }) },
    { key: 'status', header: t('super.col.status'), render: (r) => <RestaurantStatus status={r.subscriptionStatus} /> },
    { key: 'createdAt', header: t('super.col.created'), render: (r) => formatDay(r.createdAt) },
    {
      key: 'actions',
      header: t('super.col.actions'),
      render: (r) => (
        <Button variant="secondary" disabled={!online} onClick={() => setTarget(r)} aria-label={`${t(r.subscriptionStatus === 'suspended' ? 'super.action.unsuspend' : 'super.action.suspend')}: ${r.name}`}>
          {t(r.subscriptionStatus === 'suspended' ? 'super.action.unsuspend' : 'super.action.suspend')}
        </Button>
      ),
    },
  ];

  return (
    <section className="mx-auto max-w-5xl">
      <PageHeader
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
          <DataTable
            caption={t('super.list.tableLabel')}
            columns={columns}
            rows={rows}
            loading={query.isPending}
            empty={
              <EmptyState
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
