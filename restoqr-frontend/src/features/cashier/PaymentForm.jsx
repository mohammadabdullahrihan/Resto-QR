import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card, Input, Money, cx } from '../../components/ui/index.js';
import { errorCode, errorMessage, fieldErrors } from '../../lib/errors.js';
import { fromPaisa, toPaisa } from '../../lib/money.js';
import { METHODS, MOBILE_METHODS, TRX_ID, sum } from './constants.js';
import { postPayment } from './api.js';

/**
 * Take the payment for the ticked (served) orders. The amount is never sent: the server adds up the orders.
 * Cash tendered and the change are for display; the server re-checks that the cash covers the bill.
 * One idempotency key per payment attempt: a retry of the SAME payment reuses it (so a lost answer can never
 * charge twice); changing method, orders, cash or TrxID is a different payment and gets a new key.
 */
export default function PaymentForm({ sessionId, orders, online, onPaid, onStale, onClosed }) {
  const { t } = useTranslation();
  const amount = sum(orders, 'total');
  const [method, setMethod] = useState('cash');
  const [tenderedText, setTenderedText] = useState('');
  const [trx, setTrx] = useState('');
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState(null);
  const attempt = useRef(null);

  const cash = method === 'cash';
  const mobile = MOBILE_METHODS.includes(method);
  const tendered = cash ? toPaisa(tenderedText) : null;
  const tenderedLow = cash && tenderedText !== '' && (tendered === null || tendered < amount);
  const trxValid = TRX_ID.test(trx);
  const ready = online && orders.length > 0 && (cash ? tendered !== null && tendered >= amount : mobile ? trxValid : true);

  const pay = useMutation({ mutationFn: postPayment });

  function keyFor(body) {
    const sig = JSON.stringify([[...body.orderIds].sort(), body.method, body.tendered ?? null, body.trxId ?? null]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: crypto.randomUUID() };
    return attempt.current.key;
  }

  async function submit(e) {
    e.preventDefault();
    if (!ready || pay.isPending) return;
    setErrors({});
    setBanner(null);
    const body = { sessionId, orderIds: orders.map((o) => o.id), method, ...(cash && { tendered }), ...(mobile && { trxId: trx }) };
    body.idempotencyKey = keyFor(body);
    try {
      const result = await pay.mutateAsync(body);
      attempt.current = null;
      onPaid(result);
    } catch (err) {
      const code = errorCode(err);
      if (code === 'DUPLICATE' && err.details?.field === 'trxId') setErrors({ trxId: t('cashier.pay.trxUsed') });
      else if (code === 'VALIDATION_ERROR') {
        const fields = fieldErrors(err);
        if (fields.tendered) setErrors({ tendered: t('cashier.pay.tenderedLow') });
        else if (fields.trxId) setErrors({ trxId: t('cashier.pay.trxInvalid') });
        else setBanner(errorMessage(t, err));
      } else if (code === 'ORDER_STATE_INVALID') onStale(err);
      else if (code === 'SESSION_CLOSED') onClosed(err);
      else setBanner(errorMessage(t, err)); // NETWORK and 5xx: the same key is reused on the next try
    }
  }

  return (
    <Card as="form" onSubmit={submit} noValidate aria-labelledby="pay-title" className="space-y-4">
      <h2 id="pay-title" className="text-xl font-bold">
        {t('cashier.pay.title')}
      </h2>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">{t('cashier.pay.method')}</legend>
        <div className="flex flex-wrap gap-2 rounded-lg bg-surface-2 p-1">
          {METHODS.map((m) => (
            <label
              key={m}
              className={cx(
                'flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border-2 px-3 text-base font-medium focus-within:ring-2 focus-within:ring-focus',
                method === m ? 'border-primary bg-surface text-text elevate-sm' : 'border-transparent text-text-2 hover:text-text',
              )}
            >
              <input type="radio" name="method" value={m} checked={method === m} onChange={() => { setMethod(m); setErrors({}); setBanner(null); }} className="sr-only" />
              {method === m && <Check aria-hidden="true" className="size-5" />}
              {t(`cashier.methods.${m}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <p className="flex items-baseline justify-between text-lg">
        <span>{t('cashier.bill.payable')}</span>
        <Money paisa={amount} className="text-2xl font-bold" />
      </p>

      {cash && (
        <div className="space-y-2">
          <Input
            label={t('cashier.pay.tendered')}
            inputMode="decimal"
            autoComplete="off"
            size="lg"
            value={tenderedText}
            onChange={(e) => setTenderedText(e.target.value)}
            error={errors.tendered ?? (tenderedLow ? t('cashier.pay.tenderedLow') : undefined)}
          />
          <Button variant="secondary" size="lg" onClick={() => setTenderedText(fromPaisa(amount))} disabled={!orders.length}>
            {t('cashier.pay.exact')}
          </Button>
          {tendered !== null && tendered >= amount && (
            <p className="flex items-baseline justify-between rounded-md bg-success-bg p-3 text-lg text-success" role="status">
              <span>{t('cashier.pay.change')}</span>
              <Money paisa={tendered - amount} className="text-2xl font-bold" />
            </p>
          )}
        </div>
      )}

      {mobile && (
        <Input
          label={t('cashier.pay.trx')}
          hint={t('cashier.pay.trxHint')}
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={12}
          size="lg"
          value={trx}
          onChange={(e) => {
            setTrx(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12));
            setErrors({});
          }}
          error={errors.trxId ?? (trx && !trxValid ? t('cashier.pay.trxInvalid') : undefined)}
        />
      )}

      {banner && <Banner tone="danger">{banner}</Banner>}
      {!online && <Banner tone="warning">{t('cashier.offlineBanner')}</Banner>}

      <Button type="submit" size="lg" className="w-full" loading={pay.isPending} disabled={!ready || pay.isPending}>
        {t('cashier.pay.submit')}
      </Button>
    </Card>
  );
}
