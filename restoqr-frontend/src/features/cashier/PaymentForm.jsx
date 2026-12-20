import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Banknote, Check, CircleCheck, Coins, CreditCard, Smartphone, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card, IconTile, Input, Money, PriceTag, cx } from '../../components/ui/index.js';
import { errorCode, errorMessage, fieldErrors } from '../../lib/errors.js';
import { fromPaisa, toPaisa } from '../../lib/money.js';
import { METHODS, MOBILE_METHODS, TRX_ID, sum } from './constants.js';
import { postPayment } from './api.js';

const METHOD_ICON = { cash: Banknote, bkash: Smartphone, nagad: Wallet, card: CreditCard };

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
    <Card as="form" onSubmit={submit} noValidate aria-labelledby="pay-title" variant="raised" padding="lg" className="space-y-5">
      <div className="flex items-center gap-3">
        <IconTile icon={Banknote} solid />
        <h2 id="pay-title" className="type-heading">
          {t('cashier.pay.title')}
        </h2>
      </div>

      <p className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-gradient-soft p-4 text-text">
        <span className="type-subheading">{t('cashier.bill.payable')}</span>
        <PriceTag paisa={amount} size="xl" />
      </p>

      <fieldset>
        <legend className="mb-2 type-label">{t('cashier.pay.method')}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {METHODS.map((m) => {
            const on = method === m;
            return (
              <label
                key={m}
                className={cx(
                  'relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 p-3 text-center shadow-sm transition-ui focus-within:ring-2 focus-within:ring-focus active:translate-y-px',
                  on ? 'border-primary bg-brand-soft text-brand-soft-fg' : 'border-border bg-surface text-text hover:border-border-strong hover:bg-surface-2',
                )}
              >
                <input type="radio" name="method" value={m} checked={on} onChange={() => { setMethod(m); setErrors({}); setBanner(null); }} className="sr-only" />
                <IconTile icon={METHOD_ICON[m]} tone={on ? 'brand' : 'neutral'} />
                <span className={cx('text-base', on ? 'font-bold' : 'font-medium')}>{t(`cashier.methods.${m}`)}</span>
                {on && (
                  <span data-testid="method-check" aria-hidden="true" className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-gradient-brand text-primary-text">
                    <Check className="size-4" />
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>

      {cash && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-48 flex-1">
              <Input
                label={t('cashier.pay.tendered')}
                inputMode="decimal"
                autoComplete="off"
                size="lg"
                value={tenderedText}
                onChange={(e) => setTenderedText(e.target.value)}
                error={errors.tendered ?? (tenderedLow ? t('cashier.pay.tenderedLow') : undefined)}
              />
            </div>
            <Button variant="soft" size="lg" onClick={() => setTenderedText(fromPaisa(amount))} disabled={!orders.length}>
              <Coins aria-hidden="true" className="size-5" />
              {t('cashier.pay.exact')}
            </Button>
          </div>
          {tendered !== null && tendered >= amount && (
            <p className="flex items-baseline justify-between rounded-2xl bg-success-bg p-4 text-lg font-medium text-success ring-1 ring-inset ring-current/15" role="status">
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
        <CircleCheck aria-hidden="true" className="size-5" />
        {t('cashier.pay.submit')}
      </Button>
    </Card>
  );
}
