import { Link } from 'react-router-dom';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../../components/PageHeader.jsx';
import { Stagger, StaggerItem } from '../../../components/motion/index.js';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Banner, Button, buttonClass, LoadingStatus, SectionHeader, Skeleton } from '../../../components/ui/index.js';
import { errorMessage } from '../../../lib/errors.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useNow } from '../../../lib/useNow.js';
import { useSubscription } from './api.js';
import { isRenewable, periodState } from './payHelpers.js';
import { History, PayPanel, StatusCard, UsageCard } from './SubscriptionParts.jsx';

function SubscriptionSkeleton() {
  return (
    <LoadingStatus className="space-y-6">
      <Skeleton className="h-48 w-full rounded-3xl md:h-40" />
      <Skeleton className="h-screen w-full rounded-3xl" />
      <Skeleton className="h-28 w-full rounded-2xl" />
    </LoadingStatus>
  );
}

// A10 (D67): the owner pays the monthly fee by hand (bKash or Nagad) and submits the TrxID; the super admin matches and confirms it.
// The fee and the pay number come from the server; the page never decides an amount. Nothing locks when the period ends: the status card only says so.
export default function SubscriptionPage() {
  const { t } = useTranslation();
  const online = useOnline();
  const now = useNow(60_000);
  const query = useSubscription();
  const data = query.data;
  const payments = data?.payments ?? [];
  const waiting = payments.find((p) => p.status === 'pending');
  const locked = !data?.payNumber || !online;
  const payId = useId();
  const [openExtend, setOpenExtend] = useState(false);
  // Nothing to decide while the period runs (more than 7 days left, every location paid): a button offers to extend it. Short, over or never paid: the payment area is just there.
  const runningFine = data ? periodState(data.paidUntil, now) === 'ok' && (data.outlets ?? []).every((o) => !isRenewable(o) || periodState(o.paidUntil, now) === 'ok') : false;
  const showPay = !runningFine || openExtend || Boolean(waiting);

  return (
    <section className="max-w-5xl">
      <PageHeader
        title={t('ops.subscription.title')}
        subtitle={t('ops.subscription.subtitle')}
        actions={
          <Link to="/admin" className={buttonClass({ variant: 'secondary' })}>
            {t('ops.subscription.back')}
          </Link>
        }
      />

      {query.isPending ? (
        <SubscriptionSkeleton />
      ) : !data ? (
        <SoftCard innerClassName="space-y-3 p-6 text-center" role="alert">
          <p className="type-heading text-text">{t('ops.subscription.loadError')}</p>
          <p className="text-text-2">{errorMessage(t, query.error)}</p>
          <Button onClick={() => query.refetch()}>{t('common.retry')}</Button>
        </SoftCard>
      ) : (
        <Stagger inView={false} className="space-y-6">
          {!online && <Banner tone="warning">{t('ops.subscription.pay.offline')}</Banner>}
          {query.isError && (
            <Banner
              tone="warning"
              action={
                <Button variant="secondary" onClick={() => query.refetch()}>
                  {t('common.retry')}
                </Button>
              }
            >
              {errorMessage(t, query.error)}
            </Banner>
          )}

          <StaggerItem>
            <StatusCard
              data={data}
              now={now}
              periodDays={data.periodDays}
              canExtend={runningFine && !waiting}
              extendOpen={openExtend}
              onToggle={() => setOpenExtend((v) => !v)}
              extendId={payId}
            />
          </StaggerItem>

          {data.usage && (
            <StaggerItem>
              <UsageCard usage={data.usage} />
            </StaggerItem>
          )}

          {showPay && (
            <StaggerItem>
              <div id={payId}>
                <SoftCard innerClassName="p-4 md:p-6">
                  <PayPanel data={data} waiting={waiting} locked={locked} now={now} heading={runningFine ? 'ops.subscription.extend.title' : 'ops.subscription.extend.titleDue'} />
                </SoftCard>
              </div>
            </StaggerItem>
          )}

          <StaggerItem>
            <SectionHeader title={t('ops.subscription.history.title')} />
            <History payments={payments} />
          </StaggerItem>
        </Stagger>
      )}
    </section>
  );
}
