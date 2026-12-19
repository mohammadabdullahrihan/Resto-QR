import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Printer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../components/PageHeader.jsx';
import { Banner, Button, buttonClass, Card, Money, SkeletonList, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { useOnline } from '../../lib/syncQueue.js';
import BillOrders from './BillOrders.jsx';
import PaymentForm from './PaymentForm.jsx';
import PrintableBill from './PrintableBill.jsx';
import PaymentRefunds from './Refunds.jsx';
import { paymentsOf, rememberPayment, startBill, useRestaurant, useSessionBill } from './api.js';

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
  const [deselected, setDeselected] = useState(() => new Set());
  const [billIssue, setBillIssue] = useState(null); // NOTHING_TO_BILL, or why opening the bill failed
  const [attempt, setAttempt] = useState(0);
  const [receipt, setReceipt] = useState(null); // what was just paid: { payment, orders } for the printable bill
  const [payments, setPayments] = useState(() => paymentsOf(id));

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

  if (bill.isPending) {
    return (
      <section className="mx-auto max-w-3xl">
        <SkeletonList rows={4} rowClassName="h-24" />
      </section>
    );
  }
  if (bill.isError && !bill.data) {
    return (
      <section className="mx-auto max-w-3xl space-y-4">
        <Banner tone="danger">{errorMessage(t, bill.error)}</Banner>
        <div className="flex gap-2">
          <Button onClick={() => bill.refetch()}>{t('common.retry')}</Button>
          <Link to={HOME} className={buttonClass({ variant: 'secondary' })}>
            {t('cashier.bill.backToList')}
          </Link>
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
  const printable = receipt ? receipt.orders : billed;

  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        title={t('cashier.bill.title', { table: session.tableLabel ?? '' })}
        actions={
          <>
            <Link to={HOME} className={buttonClass({ variant: 'secondary', size: 'lg' })}>
              <ArrowLeft aria-hidden="true" className="size-5" />
              {t('cashier.bill.backToList')}
            </Link>
            {printable.length > 0 && (
              <Button variant="secondary" size="lg" onClick={print}>
                <Printer aria-hidden="true" className="size-5" />
                {t('cashier.bill.print')}
              </Button>
            )}
          </>
        }
      />

      {!online && <Banner tone="warning">{t('cashier.offlineBanner')}</Banner>}
      {bill.isError && (
        <Banner tone="danger" action={<Button variant="secondary" onClick={() => bill.refetch()}>{t('common.retry')}</Button>}>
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
        <Banner tone="success" action={<Button variant="secondary" size="lg" onClick={print}>{t('cashier.pay.printReceipt')}</Button>}>
          <p className="font-medium">{t('cashier.pay.success')}</p>
          {receipt.payment.change != null && receipt.payment.change > 0 && (
            <p>
              {t('cashier.pay.change')}: <Money paisa={receipt.payment.change} className="font-bold" />
            </p>
          )}
        </Banner>
      )}
      {b.unservedCount > 0 && <Banner tone="warning">{t('cashier.bill.unservedWarning', { count: b.unservedCount })}</Banner>}

      <BillOrders orders={b.orders} selectable={!closed && !receipt} deselected={deselected} onToggle={toggle} />

      {billed.length > 0 && (
        <Card as="section" aria-label={t('cashier.bill.totals')} className="space-y-1">
          <p className="flex"><span className="flex-1">{t('common.subtotal')}</span><Money paisa={b.subtotal} /></p>
          <p className="flex"><span className="flex-1">{t('cashier.bill.vat', { percent: vat })}</span><Money paisa={b.vat} /></p>
          <p className="flex"><span className="flex-1">{t('cashier.bill.service', { percent: service })}</span><Money paisa={b.serviceCharge} /></p>
          <p className="flex border-t border-border pt-2 text-xl font-bold"><span className="flex-1">{t('common.total')}</span><Money paisa={b.total} /></p>
          {b.paid > 0 && <p className="flex text-text-2"><span className="flex-1">{t('cashier.bill.alreadyPaid')}</span><Money paisa={b.paid} /></p>}
        </Card>
      )}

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

      {payments.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-xl font-bold">{t('cashier.refund.section')}</h2>
          {payments.map((p) => (
            <PaymentRefunds key={p.id} payment={p} orders={paidOrders.filter((o) => p.orderIds.includes(o.id))} online={online} />
          ))}
        </div>
      )}

      <PrintableBill restaurant={restaurant.data} tableLabel={session.tableLabel} orders={printable} payment={receipt?.payment} />
    </section>
  );
}
