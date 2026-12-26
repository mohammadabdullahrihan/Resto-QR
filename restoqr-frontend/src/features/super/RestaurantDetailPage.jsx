import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Building2, CalendarDays, MapPin, Percent, Phone, ReceiptText, Tag } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import SoftCard from '../../components/staff/SoftCard.jsx';
import StatTile from '../../components/staff/StatTile.jsx';
import { Badge, Banner, Button, buttonClass, Card, EmptyState, SectionHeader, Skeleton } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { formatDateTime } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { InitialsTile } from '../admin/tiles.jsx';
import { useRestaurant } from './api.js';
import RestaurantStatus from './RestaurantStatus.jsx';
import SuspendDialog from './SuspendDialog.jsx';

function Row({ icon: Icon, label, children }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
      <dt className="flex w-40 shrink-0 items-center gap-2 text-sm font-medium text-text-2">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {label}
      </dt>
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
        icon={Building2}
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
        <div>
          <SectionHeader title={t('super.detail.info')} />
          <SoftCard elevate="lg" innerClassName="p-5 md:p-6">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <InitialsTile name={r.name} image={r.logo} size="lg" />
              <RestaurantStatus status={r.subscriptionStatus} />
              <Badge tone="neutral" icon={Tag}>
                {t(`super.plan.${r.plan}`, { defaultValue: r.plan })}
              </Badge>
            </div>
            <dl className="divide-y divide-border-soft">
              <Row icon={Percent} label={t('super.detail.vat')}>
                {r.vatPercent}%
              </Row>
              <Row icon={ReceiptText} label={t('super.detail.service')}>
                {r.serviceChargePercent}%
              </Row>
              <Row icon={Phone} label={t('super.detail.phone')}>
                {r.phone ? <span dir="ltr">{r.phone}</span> : none}
              </Row>
              <Row icon={MapPin} label={t('super.detail.address')}>
                {r.address ?? none}
              </Row>
              <Row icon={CalendarDays} label={t('super.detail.created')}>
                {r.createdAt ? formatDateTime(r.createdAt) : none}
              </Row>
            </dl>
          </SoftCard>
        </div>

        <div>
          <SectionHeader title={t('super.detail.counts')} subtitle={t('super.detail.scope')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <StatTile label={t('super.detail.users')} value={counts.users} />
            <StatTile label={t('super.detail.tables')} value={counts.tables} />
          </div>
        </div>
      </div>

      <SuspendDialog restaurant={confirming ? r : null} onClose={() => setConfirming(false)} />
    </section>
  );
}
