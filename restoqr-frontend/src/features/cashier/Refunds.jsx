import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleX, Hourglass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ApproverPinModal from '../../components/ApproverPinModal.jsx';
import { Banner, Button, Card, Input, LoadingStatus, Money, Select, Sheet, Skeleton, Textarea, cx, toast } from '../../components/ui/index.js';
import { REFUND_REASONS } from '../../lib/enums.js';
import { errorCode, errorMessage, fieldErrors } from '../../lib/errors.js';
import { formatTaka, fromPaisa, toPaisa } from '../../lib/money.js';
import { decideRefund, refundCap, requestRefund, useRefunds } from './api.js';

// Icon + words + tint: a refund's state is never colour alone.
const CHIP = {
  requested: ['bg-warning-bg text-warning', Hourglass],
  approved: ['bg-success-bg text-success', CircleCheck],
  denied: ['bg-danger-bg text-danger', CircleX],
};

/**
 * Refunds of ONE payment (from any device: the paid order says which payment settled it): ask for a refund per paid
 * order, see its status, and decide it right here with a manager's/owner's PIN (the session user stays the cashier; the server refuses self-approval).
 */
export default function PaymentRefunds({ payment, orders, online }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const refunds = useRefunds(payment.id);
  const [asking, setAsking] = useState(null); // the order a refund is being requested for
  const [deciding, setDeciding] = useState(null); // { refund, decision }

  const list = refunds.data ?? [];
  const approved = list.filter((r) => r.status === 'approved').reduce((n, r) => n + r.amount, 0);
  const remaining = Math.max(0, payment.amount - approved);
  const refresh = () => qc.invalidateQueries({ queryKey: ['refunds'] });
  const orderNo = (id) => orders.find((o) => o.id === id)?.orderNo;
  const capOf = (o) => refundCap(o, list, remaining); // per ORDER: its own total minus its refunds, within what the payment has left

  async function decide({ approverId, pin, note }) {
    const { refund, decision } = deciding;
    try {
      await decideRefund(refund.id, decision === 'approved' ? 'approve' : 'deny', { approverId, pin, ...(note && { note }) });
    } catch (err) {
      if (['REFUND_STATE_INVALID', 'OVER_REFUND'].includes(errorCode(err))) {
        // Decided elsewhere meanwhile (or no longer fits): the server's state wins; show it.
        toast.error(errorMessage(t, err));
        setDeciding(null);
        refresh();
        return;
      }
      throw err; // the PIN modal maps SELF_APPROVAL / wrong PIN / PIN_LOCKED and keeps itself open
    }
    toast.success(t(decision === 'approved' ? 'cashier.refund.approvedToast' : 'cashier.refund.deniedToast'));
    setDeciding(null);
    refresh();
  }

  return (
    <Card variant="flat" className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="type-subheading font-bold">{payment.method ? t('cashier.refund.paymentTitle', { method: t(`cashier.methods.${payment.method}`) }) : t('cashier.refund.paymentTitleAny')}</h3>
        <Money paisa={payment.amount} className="font-bold" />
        {approved > 0 && <span className="text-sm text-text-2">{t('cashier.refund.refundedSoFar', { amount: formatTaka(approved) })}</span>}
      </div>

      <ul className="space-y-2">
        {orders.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-2 p-2 pl-3">
            <span className="flex-1">
              {t('cashier.bill.order', { orderNo: o.orderNo })} · <Money paisa={o.total} />
            </span>
            <Button variant="secondary" size="lg" disabled={!online || capOf(o) === 0} onClick={() => setAsking(o)} aria-label={t('cashier.refund.askFor', { orderNo: o.orderNo })}>
              {t('cashier.refund.ask')}
            </Button>
          </li>
        ))}
      </ul>

      {refunds.isPending && (
        <LoadingStatus>
          <Skeleton className="h-12 w-full" />
        </LoadingStatus>
      )}

      {refunds.isError && (
        <Banner tone="danger" action={<Button variant="secondary" onClick={() => refunds.refetch()}>{t('common.retry')}</Button>}>
          {errorMessage(t, refunds.error)}
        </Banner>
      )}

      {list.length > 0 && (
        <ul className="space-y-2 border-t border-dashed border-border pt-3" aria-label={t('cashier.refund.list')}>
          {list.map((r) => {
            const [chipTone, ChipIcon] = CHIP[r.status] ?? CHIP.requested;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-2">
                <span id={`refund-${r.id}`} className="flex-1">
                  {t('cashier.bill.order', { orderNo: orderNo(r.orderId) ?? '' })} · <Money paisa={r.amount} /> · {t(`cashier.refund.reasons.${r.reasonCode}`)}
                </span>
                <span className={cx('inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ring-current/15', chipTone)}>
                  <ChipIcon aria-hidden="true" className="size-4" />
                  {t(`cashier.refund.status.${r.status}`)}
                </span>
                {r.status === 'requested' && (
                  <>
                    <Button size="lg" disabled={!online} aria-describedby={`refund-${r.id}`} onClick={() => setDeciding({ refund: r, decision: 'approved' })}>
                      {t('cashier.refund.approve')}
                    </Button>
                    <Button variant="secondary" size="lg" disabled={!online} aria-describedby={`refund-${r.id}`} onClick={() => setDeciding({ refund: r, decision: 'denied' })}>
                      {t('cashier.refund.deny')}
                    </Button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <RefundDialog
        key={asking?.id ?? 'none'}
        order={asking}
        payment={payment}
        cap={asking ? capOf(asking) : 0}
        onClose={() => setAsking(null)}
        onDone={() => {
          setAsking(null);
          toast.success(t('cashier.refund.requestedToast'));
          refresh();
        }}
      />

      <ApproverPinModal
        open={Boolean(deciding)}
        onClose={() => setDeciding(null)}
        title={t(deciding?.decision === 'denied' ? 'cashier.refund.denyTitle' : 'cashier.refund.approveTitle')}
        confirmLabel={t(deciding?.decision === 'denied' ? 'cashier.refund.deny' : 'cashier.refund.approve')}
        noteRequired={deciding?.decision === 'denied'}
        onSubmit={decide}
      />
    </Card>
  );
}

/** Amount, reason code and (for "other") a note. `details.remaining` of an OVER_REFUND refills the maximum. */
function RefundDialog({ order, payment, cap, onClose, onDone }) {
  const { t } = useTranslation();
  const [amountText, setAmountText] = useState(order ? fromPaisa(cap) : '');
  const [reason, setReason] = useState(REFUND_REASONS[0]);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  const amount = toPaisa(amountText);
  const amountOk = amount !== null && amount >= 1 && amount <= cap;
  const noteOk = reason !== 'other' || note.trim() !== '';

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const next = {};
    if (!amountOk) next.amount = t('cashier.refund.amountInvalid', { max: formatTaka(cap) });
    if (!noteOk) next.note = t('cashier.refund.noteRequired');
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setBanner(null);
    try {
      await requestRefund({ paymentId: payment.id, orderId: order.id, amount, reasonCode: reason, ...(note.trim() && { note: note.trim() }) });
      onDone();
    } catch (err) {
      const code = errorCode(err);
      if (code === 'OVER_REFUND') {
        const left = Number(err.details?.remaining);
        if (Number.isSafeInteger(left) && left >= 0) setAmountText(fromPaisa(left));
        setErrors({ amount: errorMessage(t, err) });
      } else if (code === 'VALIDATION_ERROR') {
        const fields = fieldErrors(err);
        setErrors({ ...(fields.amount && { amount: t('cashier.refund.amountInvalid', { max: formatTaka(cap) }) }), ...(fields.note && { note: t('cashier.refund.noteRequired') }) });
        if (!fields.amount && !fields.note) setBanner(errorMessage(t, err));
      } else setBanner(errorMessage(t, err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={Boolean(order)}
      exit
      onClose={onClose}
      variant="dialog"
      title={t('cashier.refund.title')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="refund-form" loading={busy}>
            {t('cashier.refund.submit')}
          </Button>
        </>
      }
    >
      <form id="refund-form" onSubmit={submit} noValidate className="space-y-4">
        {order && <p className="text-text-2">{t('cashier.bill.order', { orderNo: order.orderNo })} · <Money paisa={order.total} /></p>}
        <Input
          label={t('cashier.refund.amount')}
          hint={t('cashier.refund.max', { max: formatTaka(cap) })}
          inputMode="decimal"
          autoComplete="off"
          data-autofocus
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          error={errors.amount}
        />
        <Select label={t('cashier.refund.reason')} value={reason} onChange={(e) => setReason(e.target.value)}>
          {REFUND_REASONS.map((r) => (
            <option key={r} value={r}>
              {t(`cashier.refund.reasons.${r}`)}
            </option>
          ))}
        </Select>
        <Textarea label={reason === 'other' ? t('cashier.refund.noteOther') : t('cashier.refund.note')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} error={errors.note} />
        {banner && <Banner tone="danger">{banner}</Banner>}
      </form>
    </Sheet>
  );
}
