import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Icon3D, Money, Sheet, Textarea, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { formatDay } from '../../lib/format.js';
import { formatTaka } from '../../lib/money.js';
import { useConfirmPayment, useRejectPayment, useRestaurant } from './api.js';

const PERIOD_DAYS = 30;
const DAY_MS = 86_400_000;
export const REASON_MAX = 200;

/** The server's answer for a payment someone already decided: the list reloads (the mutation does it) and the dialog closes. */
function failed(t, err, onClose) {
  toast.error(errorMessage(t, err));
  if (errorCode(err) === 'PAYMENT_STATE_INVALID') onClose();
}

/**
 * Confirm: restates the restaurant, the TrxID and the amount, the date the paid period will run to and a reminder to match the TrxID
 * and the amount in the bKash/Nagad app first. The date is `max(now, paidUntil) + 30 days` from the restaurant's own record, shown only
 * when that record says what its paidUntil is; the server decides the real value.
 */
export function ConfirmPaymentDialog({ payment, onClose }) {
  const { t } = useTranslation();
  const confirm = useConfirmPayment();
  const restaurant = useRestaurant(payment.restaurant.id).data?.restaurant ?? payment.restaurant;
  const known = 'paidUntil' in restaurant;
  const [openedAt] = useState(() => Date.now()); // read once when the dialog opens, so the shown date does not move while it is open
  const base = Math.max(openedAt, restaurant.paidUntil ? Date.parse(restaurant.paidUntil) : 0);
  const name = payment.restaurant.name;
  const amount = formatTaka(payment.expectedPaisa);
  const covers = payment.covers?.length > 1 ? payment.covers : null; // D76: one payment, several locations

  return (
    <Sheet
      open
      exit={!confirm.isPending}
      onClose={onClose}
      variant="dialog"
      title={t('super.payments.confirmTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} data-autofocus>
            {t('common.cancel')}
          </Button>
          <Button
            loading={confirm.isPending}
            onClick={() =>
              confirm.mutate(payment.id, {
                onSuccess: () => {
                  toast.success(t('super.payments.confirmed'));
                  onClose();
                },
                onError: (err) => failed(t, err, onClose),
              })
            }
          >
            {t('super.payments.confirmAction')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-4 rounded-2xl bg-brand-soft p-4">
          <Icon3D name="receipt" size="xl" />
          <div className="min-w-0">
            <p className="break-words type-subheading text-text">{name}</p>
            <p className="type-stat text-text">
              <Money paisa={payment.expectedPaisa} />
            </p>
            <p dir="ltr" className="break-all text-sm font-medium tabular-nums text-text-2">
              {payment.trxId}
            </p>
          </div>
        </div>
        {covers && (
          <div className="rounded-2xl border border-border-soft p-4" data-testid="confirm-covers">
            <p className="type-label text-text">{t('super.payments.coversTitle', { count: covers.length })}</p>
            <ul className="mt-2 list-disc space-y-1 ps-5 text-base text-text">
              {covers.map((c) => (
                <li key={c.id} className="break-words">
                  {c.name}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-base text-text">
          {covers
            ? t('super.payments.confirmBodyGroup', { name, amount, count: covers.length, days: PERIOD_DAYS })
            : known
            ? t('super.payments.confirmBody', { name, amount, date: formatDay(new Date(base + PERIOD_DAYS * DAY_MS).toISOString()) })
            : t('super.payments.confirmBodyDays', { name, amount, count: PERIOD_DAYS })}
        </p>
        <Banner tone="warning">{t('super.payments.confirmCheck', { trx: payment.trxId })}</Banner>
      </div>
    </Sheet>
  );
}

/** Reject: a reason of 1-200 characters, which the restaurant will read. */
export function RejectPaymentDialog({ payment, onClose }) {
  const { t } = useTranslation();
  const reject = useRejectPayment();
  const [reason, setReason] = useState('');
  const [error, setError] = useState();

  function submit() {
    const text = reason.trim();
    if (!text || text.length > REASON_MAX) return setError(t('super.payments.reasonErr'));
    return reject.mutate(
      { id: payment.id, reason: text },
      {
        onSuccess: () => {
          toast.success(t('super.payments.rejected'));
          onClose();
        },
        onError: (err) => failed(t, err, onClose),
      },
    );
  }

  return (
    <Sheet
      open
      exit={!reject.isPending}
      onClose={onClose}
      variant="dialog"
      title={t('super.payments.rejectTitle')}
      dirty={reason.trim() !== ''}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('super.payments.keep')}
          </Button>
          <Button variant="danger" loading={reject.isPending} onClick={submit}>
            {t('super.payments.rejectAction')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-base text-text-2">{t('super.payments.rejectBody', { name: payment.restaurant.name, trx: payment.trxId })}</p>
        <Textarea
          label={t('super.payments.reason')}
          hint={t('super.payments.reasonHint')}
          value={reason}
          maxLength={REASON_MAX}
          onChange={(e) => {
            setReason(e.target.value);
            setError(undefined);
          }}
          error={error}
          required
          data-autofocus
        />
      </div>
    </Sheet>
  );
}
