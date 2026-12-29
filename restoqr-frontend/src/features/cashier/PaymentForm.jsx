import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Banknote, Check, CircleCheck, Coins, CreditCard, Smartphone, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card, Chip, IconTile, Input, Money, PriceTag, cx } from '../../components/ui/index.js';
import { errorCode, errorMessage, fieldErrors } from '../../lib/errors.js';
import { fromPaisa, toPaisa } from '../../lib/money.js';
import { METHODS, MOBILE_METHODS, TRX_ID, sum } from './constants.js';
import { postPayment } from './api.js';
import SplitHelper from './SplitHelper.jsx';
import { percentOf } from './split.js';

const TIP_PERCENTS = [5, 10];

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
  const [tipChoice, setTipChoice] = useState('none'); // 'none' | '5' | '10' | 'custom' (D97)
  const [tipText, setTipText] = useState('');
  const [tenderedText, setTenderedText] = useState('');
  const [trx, setTrx] = useState('');
  const [errors, setErrors] = useState({});
  const [banner, setBanner] = useState(null);
  const attempt = useRef(null);

  const cash = method === 'cash';
  const mobile = MOBILE_METHODS.includes(method);
  // The tip is what the guest adds on top: not sales, not taxed. The server refuses one larger than the bill.
  const customTip = tipChoice === 'custom' ? toPaisa(tipText || '0') : null;
  const tip = tipChoice === 'none' ? 0 : tipChoice === 'custom' ? customTip ?? 0 : percentOf(amount, Number(tipChoice));
  const tipBad = tipChoice === 'custom' && tipText !== '' && (customTip === null || customTip > amount);
  const payTotal = amount + tip; // what the guest hands over in all
  const tendered = cash ? toPaisa(tenderedText) : null;
  const tenderedLow = cash && tenderedText !== '' && (tendered === null || tendered < payTotal);
  const trxValid = TRX_ID.test(trx);
  const ready = online && orders.length > 0 && !tipBad && (cash ? tendered !== null && tendered >= payTotal : mobile ? trxValid : true);

  const pay = useMutation({ mutationFn: postPayment });

  function keyFor(body) {
    const sig = JSON.stringify([[...body.orderIds].sort(), body.method, body.tendered ?? null, body.trxId ?? null, body.tip ?? 0]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: crypto.randomUUID() };
    return attempt.current.key;
  }

  async function submit(e) {
    e.preventDefault();
    if (!ready || pay.isPending) return;
    setErrors({});
    setBanner(null);
    const body = { sessionId, orderIds: orders.map((o) => o.id), method, ...(tip > 0 && { tip }), ...(cash && { tendered }), ...(mobile && { trxId: trx }) };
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
        if (fields.tip) setErrors({ tip: t('cashier.tip.invalid') });
        else if (fields.tendered) setErrors({ tendered: t('cashier.pay.tenderedLow') });
        else if (fields.trxId) setErrors({ trxId: t('cashier.pay.trxInvalid') });
        else setBanner(errorMessage(t, err));
      } else if (code === 'ORDER_STATE_INVALID') onStale(err);
      else if (code === 'SESSION_CLOSED') onClosed(err);
      else setBanner(errorMessage(t, err)); // NETWORK and 5xx: the same key is reused on the next try
    }
  }

  return (
    <Card as="form" onSubmit={submit} noValidate aria-labelledby="pay-title" variant="raised" padding="lg" className="space-y-5 rounded-3xl elevate-lg">
      <h2 id="pay-title" className="type-heading">
        {t('cashier.pay.title')}
      </h2>

      <p className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-2 p-4 text-text">
        <span className="type-subheading">{t('cashier.bill.payable')}</span>
        <PriceTag paisa={amount} size="xl" />
      </p>

      <SplitHelper total={payTotal} />

      <fieldset className="space-y-2">
        <legend className="mb-2 type-label">{t('cashier.tip.title')}</legend>
        <div role="group" aria-label={t('cashier.tip.title')} className="flex flex-wrap gap-2">
          <Chip active={tipChoice === 'none'} onClick={() => { setTipChoice('none'); setErrors({}); }}>
            {t('cashier.tip.none')}
          </Chip>
          {TIP_PERCENTS.map((p) => (
            <Chip key={p} active={tipChoice === String(p)} onClick={() => { setTipChoice(String(p)); setErrors({}); }}>
              {t('cashier.tip.percent', { percent: p })}
            </Chip>
          ))}
          <Chip active={tipChoice === 'custom'} onClick={() => { setTipChoice('custom'); setErrors({}); }}>
            {t('cashier.tip.custom')}
          </Chip>
        </div>
        {tipChoice === 'custom' && (
          <Input
            label={t('cashier.tip.amount')}
            inputMode="decimal"
            autoComplete="off"
            size="lg"
            value={tipText}
            onChange={(e) => { setTipText(e.target.value); setErrors({}); }}
            error={errors.tip ?? (tipBad ? t('cashier.tip.invalid') : undefined)}
          />
        )}
        {tip > 0 && (
          <p className="flex items-baseline justify-between gap-2 rounded-2xl bg-brand-soft px-4 py-3 text-brand-soft-fg motion-safe:animate-pop-in" role="status">
            <span>{t('cashier.tip.total')}</span>
            <Money paisa={payTotal} className="text-xl font-bold" />
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-2 type-label">{t('cashier.pay.method')}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {METHODS.map((m) => {
            const on = method === m;
            return (
              <label
                key={m}
                className={cx(
                  'relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 p-3 text-center transition-ui focus-within:ring-2 focus-within:ring-focus active:translate-y-px',
                  on ? 'border-primary bg-surface text-text' : 'border-border bg-surface text-text hover:border-border-strong hover:bg-surface-2',
                )}
              >
                <input type="radio" name="method" value={m} checked={on} onChange={() => { setMethod(m); setErrors({}); setBanner(null); }} className="sr-only" />
                <IconTile icon={METHOD_ICON[m]} />
                <span className={cx('text-base', on ? 'font-bold' : 'font-medium')}>{t(`cashier.methods.${m}`)}</span>
                {on && (
                  <span data-testid="method-check" aria-hidden="true" className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-text">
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
            <Button variant="soft" size="lg" onClick={() => setTenderedText(fromPaisa(payTotal))} disabled={!orders.length}>
              <Coins aria-hidden="true" className="size-5" />
              {t('cashier.pay.exact')}
            </Button>
          </div>
          {tendered !== null && tendered >= payTotal && (
            <p className="flex items-baseline justify-between rounded-2xl bg-success-bg p-4 text-lg font-medium text-success ring-1 ring-inset ring-current/15" role="status">
              <span>{t('cashier.pay.change')}</span>
              <Money paisa={tendered - payTotal} className="text-2xl font-bold" />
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
