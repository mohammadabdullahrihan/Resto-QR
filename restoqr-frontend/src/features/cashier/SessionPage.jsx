import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, DoorClosed, Printer, ShieldAlert, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { tableTitle } from '../../lib/tableTitle.js';
import PageHeader from '../../components/PageHeader.jsx';
import BackLink from '../../components/staff/BackLink.jsx';
import SoftCard from '../../components/staff/SoftCard.jsx';
import SuccessBurst from '../../components/staff/SuccessBurst.jsx';
import PaperSelect from '../../components/staff/PaperSelect.jsx';
import { Banner, Button, buttonClass, ConfirmDialog, cx, IconTile, LoadingStatus, Money, PriceTag, Skeleton, toast } from '../../components/ui/index.js';
import { useAuthStore } from '../../stores/authStore.js';
import { errorCode, errorMessage, isNetworkError } from '../../lib/errors.js';
import { formatTaka } from '../../lib/money.js';
import { getPaper, savePaper } from '../../lib/printPaper.js';
import { useOnline } from '../../lib/syncQueue.js';
import BillOrders from './BillOrders.jsx';
import PaymentForm from './PaymentForm.jsx';
import PrintableBill from './PrintableBill.jsx';
import PaymentRefunds from './Refunds.jsx';
import BillCallAlert from './BillCallAlert.jsx';
import { closeWithoutPayment, paymentsOf, refundTargets, rememberPayment, startBill, useRestaurant, useSessionBill } from './api.js';

const HOME = '/staff/cashier';

/** X2: the bill of one table, the payment, the printable bill and refunds. The server's totals are shown as they are. */
export default function SessionPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const online = useOnline();
  const bill = useSessionBill(id);
  const restaurant = useRestaurant();
  const [paper, setPaper] = useState(getPaper); // the device's receipt paper (D75), saved on this device
  const changePaper = (value) => {
    savePaper(value);
    setPaper(value);
  };
  const [deselected, setDeselected] = useState(() => new Set());
  const [billIssue, setBillIssue] = useState(null); // NOTHING_TO_BILL, or why opening the bill failed
  const [attempt, setAttempt] = useState(0);
  const [receipt, setReceipt] = useState(null); // what was just paid: { payment, orders } for the printable bill
  const [payments, setPayments] = useState(() => paymentsOf(id));
  const role = useAuthStore((s) => s.user?.role);
  const [walkout, setWalkout] = useState({ open: false, busy: false });

  // Paying removes the form the cashier was in: focus moves to the receipt card (which is also a live region), not to <body>.
  const receiptRef = useRef(null);
  useEffect(() => {
    if (receipt) receiptRef.current?.focus({ preventScroll: false });
  }, [receipt]);

  // Opening the screen opens the bill: the session goes to `billing` and the totals are recomputed.
  useEffect(() => {
    if (!online) return undefined;
    let live = true;
    startBill(id)
      .then((res) => {
        if (!live) return;
        setBillIssue(null);
        qc.setQueryData(['sessions', 'bill', id], res);
      })
      .catch((err) => {
        if (!live) return;
        if (errorCode(err) === 'SESSION_CLOSED') {
          toast.error(errorMessage(t, err));
          navigate(HOME, { replace: true });
        } else setBillIssue(err);
      });
    return () => {
      live = false;
    };
    // `t` and `navigate` are stable enough; re-running on them would re-open the bill needlessly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, online, attempt, qc]);

  // Rendered by every branch below, including the loading and failed ones: offline is the first thing to say.
  const offlineBanner = !online && <Banner tone="warning">{t('cashier.offlineBanner')}</Banner>;
  const loadFailed = bill.isError ? (
    <Banner tone={isNetworkError(bill.error) ? 'warning' : 'danger'}>{errorMessage(t, bill.error)}</Banner>
  ) : null;

  const back = <BackLink to={HOME}>{t('cashier.bill.backToList')}</BackLink>;

  if (bill.isPending) {
    return (
      <section className="mx-auto max-w-3xl space-y-4">
        <div>{back}</div>
        {offlineBanner}
        <BillCallAlert />
        <BillSkeleton />
      </section>
    );
  }
  if (bill.isError && !bill.data) {
    return (
      <section className="mx-auto max-w-3xl space-y-4">
        <div>{back}</div>
        {offlineBanner}
        <BillCallAlert />
        {loadFailed}
        <div className="flex gap-2">
          <Button onClick={() => bill.refetch()}>{t('common.retry')}</Button>
        </div>
      </section>
    );
  }

  const { session, bill: b } = bill.data;
  const closed = session.status === 'closed';
  const payable = b.orders.filter((o) => o.billable && o.status === 'served');
  const selected = payable.filter((o) => !deselected.has(o.id));
  const paidOrders = b.orders.filter((o) => o.status === 'paid');
  const billed = b.orders.filter((o) => o.billable);
  const vat = billed[0]?.vatPercent ?? restaurant.data?.vatPercent ?? 0;
  const service = billed[0]?.serviceChargePercent ?? restaurant.data?.serviceChargePercent ?? 0;
  const targets = refundTargets(paidOrders, payments); // from the paid orders' own paymentId, on any device
  const refreshBill = () => qc.invalidateQueries({ queryKey: ['sessions'] });

  function toggle(orderId) {
    setDeselected((prev) => {
      const next = new Set(prev);
      if (!next.delete(orderId)) next.add(orderId);
      return next;
    });
  }

  function paid({ payment, orders: after }) {
    const snapshot = { ...payment, tendered: payment.tendered ?? null };
    rememberPayment(id, snapshot);
    setPayments(paymentsOf(id));
    setReceipt({ payment: snapshot, orders: selected.filter((o) => after.some((a) => a.id === o.id)) });
    toast.success(t('cashier.pay.success'));
    refreshBill();
  }

  const print = () => window.print();
  // Write off a party that left without paying: only the owner or a manager, never while the bill is being paid here.
  const canWalkout = !closed && !receipt && ['owner', 'manager'].includes(role) && billed.length > 0;
  async function confirmWalkout() {
    setWalkout({ open: true, busy: true });
    try {
      await closeWithoutPayment(id);
      toast.success(t('cashier.walkout.done'));
      refreshBill();
      navigate(HOME, { replace: true });
    } catch (err) {
      setWalkout({ open: false, busy: false });
      toast.error(errorMessage(t, err));
      refreshBill();
    }
  }
  const printable = receipt ? receipt.orders : billed;

  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <BillCallAlert />
      <div>
        {back}
        <PageHeader
          className="mb-0"
          title={t('cashier.bill.title', { table: session.tableLabel ? tableTitle(t, 'cashier.list.table', session.tableLabel) : '' })}
          actions={
            printable.length > 0 && (
              <div className="flex flex-wrap items-end gap-2">
                <PaperSelect value={paper} onChange={changePaper} className="w-44" />
                <Button variant="secondary" size="lg" disabled={!restaurant.data} onClick={print}>
                  <Printer aria-hidden="true" className="size-5" />
                  {t('cashier.bill.print')}
                </Button>
              </div>
            )
          }
        />
      </div>

      {offlineBanner}
      {restaurant.isError && (
        <Banner tone="warning" action={<Button variant="secondary" onClick={() => restaurant.refetch()}>{t('common.retry')}</Button>}>
          {t('cashier.bill.restaurantFailed')}
        </Banner>
      )}
      {bill.isError && (
        <Banner tone={isNetworkError(bill.error) ? 'warning' : 'danger'} action={<Button variant="secondary" onClick={() => bill.refetch()}>{t('common.retry')}</Button>}>
          {errorMessage(t, bill.error)}
        </Banner>
      )}
      {billIssue && (
        <Banner
          tone={errorCode(billIssue) === 'NOTHING_TO_BILL' ? 'info' : 'danger'}
          action={errorCode(billIssue) === 'NOTHING_TO_BILL' ? undefined : <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>{t('common.retry')}</Button>}
        >
          {errorMessage(t, billIssue)}
        </Banner>
      )}
      {closed && <Banner tone="info">{t('cashier.bill.closed')}</Banner>}
      {receipt && (
        <SoftCard ref={receiptRef} tabIndex={-1} elevate="lg" className="focus:outline-none" innerClassName="flex flex-wrap items-center gap-4 p-5" role="status" data-testid="pay-success">
          <SuccessBurst />
          <div className="min-w-0 flex-1 text-text">
            <p className="type-heading">{t('cashier.pay.success')}</p>
            {receipt.payment.change != null && receipt.payment.change > 0 && (
              <p className="text-lg text-text-2">
                {t('cashier.pay.change')}: <Money paisa={receipt.payment.change} className="font-bold text-text" />
              </p>
            )}
          </div>
          <Button variant="secondary" size="lg" disabled={!restaurant.data} onClick={print}>
            {t('cashier.pay.printReceipt')}
          </Button>
        </SoftCard>
      )}
      {b.unservedCount > 0 && <Banner tone="warning">{t('cashier.bill.unservedWarning', { count: b.unservedCount })}</Banner>}

      <SoftCard elevate="lg" innerClassName="overflow-hidden p-0">
        <div className="flex flex-col items-center gap-1 border-b border-dashed border-border p-4 text-center text-text">
          {restaurant.data?.name && <p className="type-heading">{restaurant.data.name}</p>}
          <p className="type-meta">
            {tableTitle(t, 'cashier.print.table', session.tableLabel ?? '')} · {t('cashier.list.orders', { count: b.orders.length })}
          </p>
        </div>
        <BillOrders orders={b.orders} selectable={!closed && !receipt} deselected={deselected} onToggle={toggle} />
        {billed.length > 0 && (
          <section aria-label={t('cashier.bill.totals')} className="border-t border-dashed border-border p-4">
            <dl className="flex flex-col gap-2">
              <TotalRow label={t('common.subtotal')} paisa={b.subtotal} className="text-text-2" />
              <TotalRow label={t('cashier.bill.vat', { percent: vat })} paisa={b.vat} className="text-text-2" />
              <TotalRow label={t('cashier.bill.service', { percent: service })} paisa={b.serviceCharge} className="text-text-2" />
              <TotalRow label={t('common.total')} paisa={b.total} total />
              {b.paid > 0 && <TotalRow label={t('cashier.bill.alreadyPaid')} paisa={b.paid} className="text-text-2" />}
            </dl>
          </section>
        )}
      </SoftCard>

      {!closed && !receipt && (
        payable.length > 0 ? (
          <PaymentForm
            sessionId={id}
            orders={selected}
            online={online}
            onPaid={paid}
            onStale={(err) => {
              toast.error(errorMessage(t, err)); // the order moved under us: show what the server says now
              setDeselected(new Set());
              refreshBill();
            }}
            onClosed={(err) => {
              toast.error(errorMessage(t, err));
              navigate(HOME, { replace: true });
            }}
          />
        ) : (
          billed.length > 0 && <Banner tone="info">{t('cashier.bill.nothingPayable')}</Banner>
        )
      )}

      <ConfirmDialog
        open={walkout.open}
        tone="danger"
        title={t('cashier.walkout.title')}
        body={t('cashier.walkout.body', { total: formatTaka(b.total) })}
        confirmLabel={t('cashier.walkout.confirm')}
        busy={walkout.busy}
        onConfirm={confirmWalkout}
        onCancel={() => setWalkout({ open: false, busy: false })}
      />

      {receipt && !closed && (
        <Button size="lg" variant="secondary" onClick={() => { setReceipt(null); setDeselected(new Set()); }}>
          {t('cashier.pay.continue')}
        </Button>
      )}
      {receipt && closed && (
        <Link to={HOME} className={buttonClass({ size: 'lg' })}>
          <CheckCircle2 aria-hidden="true" className="size-5" />
          {t('cashier.pay.done')}
        </Link>
      )}

      {(targets.length > 0 || canWalkout) && (
        <section aria-labelledby="special-title" className="mt-8 space-y-4 rounded-2xl border border-dashed border-danger/40 p-4">
          <div className="flex items-center gap-3">
            <IconTile icon={ShieldAlert} tone="danger" size="sm" />
            <div className="min-w-0">
              <h2 id="special-title" className="type-subheading text-text">
                {t('cashier.zone.title')}
              </h2>
              <p className="type-meta">{t('cashier.zone.hint')}</p>
            </div>
          </div>

          {targets.length > 0 && (
            <div className="space-y-3">
              <h3 className="flex items-center gap-2 type-label text-text">
                <Undo2 aria-hidden="true" className="size-4" />
                {t('cashier.refund.section')}
              </h3>
              {targets.map(({ payment, orders }) => (
                <PaymentRefunds key={payment.id} payment={payment} orders={orders} online={online} />
              ))}
            </div>
          )}

          {canWalkout && (
            <div className="space-y-1">
              <Button size="lg" variant="secondary" disabled={!online || b.unservedCount > 0} onClick={() => setWalkout({ open: true, busy: false })}>
                <DoorClosed aria-hidden="true" className="size-5" />
                {t('cashier.walkout.button')}
              </Button>
              {b.unservedCount > 0 && <p className="text-sm text-text-2">{t('cashier.walkout.blocked')}</p>}
            </div>
          )}
        </section>
      )}

      <PrintableBill restaurant={restaurant.data} tableLabel={session.tableLabel} orders={printable} payment={receipt?.payment} paper={paper} />
    </section>
  );
}

function TotalRow({ label, paisa, className, total = false }) {
  return (
    <div className={cx('flex items-center gap-2', total ? 'mt-2 border-t border-border pt-4 text-text' : className)}>
      <dt className={cx('flex-1', total && 'type-subheading')}>{label}</dt>
      <dd>{total ? <PriceTag paisa={paisa} size="xl" /> : <Money paisa={paisa} />}</dd>
    </div>
  );
}

/** Receipt-shaped placeholder while the bill opens. */
function BillSkeleton() {
  return (
    <LoadingStatus className="space-y-4">
      <Skeleton className="h-9 w-56" />
      <div aria-hidden="true" className="surface-card overflow-hidden">
        <div className="flex flex-col items-center gap-2 border-b border-dashed border-border p-4">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-52" />
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 border-b border-border-soft p-4">
            <Skeleton className="size-6 rounded-md" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-48 max-w-full" />
            </div>
            <Skeleton className="h-6 w-20" />
          </div>
        ))}
        <div className="space-y-2 p-4">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="ml-auto h-8 w-32" />
        </div>
      </div>
      <Skeleton className="h-48 w-full rounded-2xl" />
    </LoadingStatus>
  );
}
