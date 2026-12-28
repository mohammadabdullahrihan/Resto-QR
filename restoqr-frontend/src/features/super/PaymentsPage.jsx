import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Phone } from 'lucide-react';
import CopyButton from '../../components/CopyButton.jsx';
import PageHeader from '../../components/PageHeader.jsx';
import { Badge, Banner, Button, Chip, ChipRow, cx, EmptyState, Icon3D, Money } from '../../components/ui/index.js';
import SoftCard from '../../components/staff/SoftCard.jsx';
import ResponsiveList from '../admin/ResponsiveList.jsx';
import { InitialsTile } from '../admin/tiles.jsx';
import { errorMessage } from '../../lib/errors.js';
import { formatDateTime } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { usePaymentCounts, useSubscriptionPayments } from './api.js';
import { ConfirmPaymentDialog, RejectPaymentDialog } from './PaymentDialogs.jsx';
import SuperNav from './SuperNav.jsx';

const FILTERS = ['pending', 'confirmed', 'rejected', 'all'];
const TONE = { pending: 'warning', confirmed: 'success', rejected: 'danger' };
const reasonOf = (p) => p.rejectReason ?? p.reason;
const sentOf = (p) => p.createdAt ?? p.submittedAt;

function StatusBadge({ status }) {
  const { t } = useTranslation();
  return (
    <Badge tone={TONE[status] ?? 'neutral'} dot className="px-3 py-1 text-sm">
      {t(`super.payments.status.${status}`, { defaultValue: status })}
    </Badge>
  );
}

/** A payment that renews several locations (D76): `covers` is [{ id, name, slug }]. */
const coversMany = (p) => (p.covers?.length ?? 0) > 1;

/** "N outlets: names", for a payment that covers more than one location. */
function Covers({ payment, className }) {
  const { t } = useTranslation();
  if (!coversMany(payment)) return null;
  return (
    <p className={cx('break-words text-caption text-text-2', className)} data-testid="payment-covers">
      <span className="font-medium text-text">{t('super.payments.covers', { count: payment.covers.length })}</span>: {payment.covers.map((c) => c.name).join(', ')}
    </p>
  );
}

/** The TrxID in a readable, selectable form with its copy button. */
function Trx({ value }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1">
      <span dir="ltr" className="break-all font-bold tabular-nums text-text">
        {value}
      </span>
      <CopyButton compact value={value} label={t('super.payments.copyTrx')} copiedLabel={t('super.payments.copied')} />
    </span>
  );
}

function RestaurantLink({ restaurant, className, chevron = false }) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/super/restaurants/${restaurant.id}`}
      aria-label={t('super.payments.openRestaurant', { name: restaurant.name })}
      className={cx('inline-flex min-h-11 items-center gap-1 break-words rounded-sm text-text underline-offset-4 hover:text-primary hover:underline', className)}
    >
      {restaurant.name}
      {chevron && <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-primary" />}
    </Link>
  );
}

// S6 (D67): the TrxIDs restaurants submitted for their monthly fee. The super admin matches each one by eye in the bKash/Nagad app, then
// confirms (the period grows by 30 days) or rejects it with a reason. Nothing here can verify a TrxID: the app only shows what the owner typed.
export default function PaymentsPage() {
  const { t } = useTranslation();
  const online = useOnline();
  const [filter, setFilter] = useState('pending');
  const [confirming, setConfirming] = useState(null); // a snapshot of the payment in the dialog, so it stays while the list refetches
  const [rejecting, setRejecting] = useState(null);
  const counts = usePaymentCounts().data;
  const query = useSubscriptionPayments(filter);
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const count = (key) => (key === 'all' ? (counts ? counts.pending + counts.confirmed + counts.rejected : undefined) : counts?.[key]);

  const columns = [
    {
      key: 'restaurant',
      header: t('super.payments.col.restaurant'),
      render: (p) => (
        <div className="flex items-center gap-3 py-2">
          <InitialsTile name={p.restaurant.name} size="sm" />
          <div className="min-w-0">
            <RestaurantLink restaurant={p.restaurant} />
            <p className="text-caption text-text-2">{formatDateTime(sentOf(p))}</p>
            <Covers payment={p} className="max-w-56" />
          </div>
        </div>
      ),
    },
    {
      key: 'trx',
      header: t('super.payments.col.trx'),
      render: (p) => (
        <div className="py-1">
          <Trx value={p.trxId} />
          <p className="text-caption text-text-2">{t(`super.payments.method.${p.method}`, { defaultValue: p.method })}</p>
        </div>
      ),
    },
    { key: 'sender', header: t('super.payments.col.sender'), render: (p) => <span dir="ltr" className="tabular-nums">{p.senderNumber}</span> },
    { key: 'amount', header: t('super.payments.col.amount'), render: (p) => <Money paisa={p.expectedPaisa} className="font-bold text-text" /> },
    {
      key: 'status',
      header: t('super.payments.col.status'),
      render: (p) => (
        <div className="space-y-1 py-1">
          <StatusBadge status={p.status} />
          {p.status === 'rejected' && reasonOf(p) && <p className="max-w-48 break-words text-caption text-danger">{reasonOf(p)}</p>}
        </div>
      ),
    },
  ];

  const rowActions = (p, btn) =>
    p.status === 'pending' ? (
      <>
        <Button {...btn} disabled={!online} onClick={() => setConfirming(p)} aria-label={t('super.payments.confirmFor', { name: p.restaurant.name })}>
          {t('super.payments.confirm')}
        </Button>
        <Button {...btn} variant="secondary" disabled={!online} onClick={() => setRejecting(p)} aria-label={t('super.payments.rejectFor', { name: p.restaurant.name })}>
          {t('super.payments.reject')}
        </Button>
      </>
    ) : null;

  // A phone card: restaurant (link) + status, the amount and method, the TrxID with copy, the sender and the time, the reject reason.
  const card = (p) => (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <InitialsTile name={p.restaurant.name} size="md" />
        <div className="min-w-0 flex-1">
          <RestaurantLink restaurant={p.restaurant} className="type-subheading" chevron />
          <Covers payment={p} className="text-sm" />
        </div>
        <StatusBadge status={p.status} />
      </div>
      <div className="flex items-baseline justify-between gap-3 rounded-xl bg-surface-2 px-4 py-3">
        <Money paisa={p.expectedPaisa} className="type-stat text-text" />
        <span className="font-medium text-text-2">{t(`super.payments.method.${p.method}`, { defaultValue: p.method })}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="text-sm text-text-2">{t('super.payments.col.trx')}</span>
        <Trx value={p.trxId} />
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-2">
        <span className="inline-flex items-center gap-2">
          <Phone aria-hidden="true" className="size-4 shrink-0" />
          <span dir="ltr" className="tabular-nums">
            {p.senderNumber}
          </span>
        </span>
        <span>{t('super.payments.sentAt', { date: formatDateTime(sentOf(p)) })}</span>
      </p>
      {p.status === 'rejected' && reasonOf(p) && <p className="rounded-xl bg-danger-bg px-3 py-2 text-sm text-danger">{t('super.payments.reasonShown', { reason: reasonOf(p) })}</p>}
    </div>
  );

  return (
    <section className="mx-auto max-w-5xl">
      <SuperNav />
      <div className="mb-6 rounded-3xl bg-brand-soft p-5 md:p-7">
        <div className="flex items-center gap-4 md:gap-6">
          <Icon3D name="card" size="2xl" className="hidden sm:block" />
          <div className="min-w-0 flex-1">
            <PageHeader className="mb-0" title={t('super.payments.title')} subtitle={t('super.payments.subtitle')} />
          </div>
        </div>
      </div>

      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('offline.needsInternet')}
        </Banner>
      )}

      <ChipRow label={t('super.payments.tabsLabel')} className="mb-4">
        {FILTERS.map((id) => (
          <Chip key={id} active={filter === id} count={count(id)} onClick={() => setFilter(id)}>
            {t(`super.payments.tab.${id}`)}
          </Chip>
        ))}
      </ChipRow>

      {query.isError && rows.length === 0 ? (
        <SoftCard role="alert" innerClassName="space-y-3 p-6 text-center">
          <p className="type-heading text-text">{t('super.payments.errorTitle')}</p>
          <p className="text-text-2">{errorMessage(t, query.error)}</p>
          <Button onClick={() => query.refetch()}>{t('common.retry')}</Button>
        </SoftCard>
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
              {t('super.payments.stale')}
            </Banner>
          )}
          <ResponsiveList
            caption={t('super.payments.listLabel')}
            columns={columns}
            actionsHeader={t('super.payments.col.actions')}
            actions={rowActions}
            card={card}
            rows={rows}
            loading={query.isPending}
            empty={
              <EmptyState
                boxed
                illustration={<Icon3D name={filter === 'pending' ? 'check' : 'receipt'} size="2xl" />}
                title={t(`super.payments.empty.${filter}`)}
                body={filter === 'pending' ? t('super.payments.empty.pendingBody') : undefined}
              />
            }
          />
          {query.hasNextPage && (
            <div className="mt-4 text-center">
              <Button variant="secondary" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
                {t('super.payments.more')}
              </Button>
            </div>
          )}
        </>
      )}

      {confirming && <ConfirmPaymentDialog payment={confirming} onClose={() => setConfirming(null)} />}
      {rejecting && <RejectPaymentDialog payment={rejecting} onClose={() => setRejecting(null)} />}
    </section>
  );
}
