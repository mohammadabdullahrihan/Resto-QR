import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import { Banner, Button, buttonClass, Card, EmptyState, Skeleton } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { formatDateTime } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useRestaurant } from './api.js';
import RestaurantStatus from './RestaurantStatus.jsx';
import SuspendDialog from './SuspendDialog.jsx';

function Row({ label, children }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
      <dt className="w-40 shrink-0 text-sm font-medium text-text-2">{label}</dt>
      <dd className="min-w-0 flex-1 break-words text-text">{children}</dd>
    </div>
  );
}

// S3: one restaurant, its numbers, and suspend/reactivate. No orders or menu content here (02 §4.7).
export default function RestaurantDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const online = useOnline();
  const query = useRestaurant(id);
  const [confirming, setConfirming] = useState(false);

  const back = (
    <Link to="/super" className={buttonClass({ variant: 'ghost' })}>
      <ArrowLeft aria-hidden="true" className="size-5" />
      {t('super.detail.back')}
    </Link>
  );

  if (query.isPending) {
    return (
      <section className="mx-auto max-w-3xl space-y-3" role="status" aria-label={t('common.loading')}>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-24 w-full" />
      </section>
    );
  }

  if (query.isError) {
    // Unknown id and an id from nowhere look the same (never reveal anything): a plain not-found card.
    const notFound = errorCode(query.error) === 'NOT_FOUND';
    return (
      <section className="mx-auto max-w-3xl">
        {back}
        <Card role={notFound ? undefined : 'alert'} className="mt-4 text-center">
          {notFound ? (
            <EmptyState title={t('super.detail.notFoundTitle')} />
          ) : (
            <div className="space-y-3">
              <p className="text-lg font-medium">{t('super.detail.loadFailed')}</p>
              <p className="text-text-2">{errorMessage(t, query.error)}</p>
              <Button onClick={() => query.refetch()}>{t('common.retry')}</Button>
            </div>
          )}
        </Card>
      </section>
    );
  }

  const { restaurant: r, counts } = query.data;
  const suspended = r.subscriptionStatus === 'suspended';
  const none = t('super.detail.none');

  return (
    <section className="mx-auto max-w-3xl">
      <div className="mb-2">{back}</div>
      <PageHeader
        title={r.name}
        subtitle={<span dir="ltr">{r.slug}</span>}
        actions={
          <Button variant={suspended ? 'primary' : 'danger'} size="lg" disabled={!online} onClick={() => setConfirming(true)}>
            {t(suspended ? 'super.action.unsuspend' : 'super.action.suspend')}
          </Button>
        }
      />
      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('offline.needsInternet')}
        </Banner>
      )}

      <div className="space-y-4">
        <Card>
          <h2 className="mb-2 text-xl font-bold">{t('super.detail.info')}</h2>
          <dl className="divide-y divide-border">
            <Row label={t('super.col.status')}>
              <RestaurantStatus status={r.subscriptionStatus} />
            </Row>
            <Row label={t('super.col.plan')}>{t(`super.plan.${r.plan}`, { defaultValue: r.plan })}</Row>
            <Row label={t('super.detail.vat')}>{r.vatPercent}%</Row>
            <Row label={t('super.detail.service')}>{r.serviceChargePercent}%</Row>
            <Row label={t('super.detail.phone')}>{r.phone ? <span dir="ltr">{r.phone}</span> : none}</Row>
            <Row label={t('super.detail.address')}>{r.address ?? none}</Row>
            <Row label={t('super.detail.created')}>{r.createdAt ? formatDateTime(r.createdAt) : none}</Row>
          </dl>
        </Card>

        <Card>
          <h2 className="mb-2 text-xl font-bold">{t('super.detail.counts')}</h2>
          <dl className="divide-y divide-border">
            <Row label={t('super.detail.users')}>{counts.users}</Row>
            <Row label={t('super.detail.tables')}>{counts.tables}</Row>
          </dl>
          <p className="mt-3 text-sm text-text-2">{t('super.detail.scope')}</p>
        </Card>
      </div>

      <SuspendDialog restaurant={confirming ? r : null} onClose={() => setConfirming(false)} />
    </section>
  );
}
