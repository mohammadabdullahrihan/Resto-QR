import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import CopyButton from '../../../components/CopyButton.jsx';
import { AnimatedNumber, AnimatePresence, m, SPRING, SPRING_SOFT, TWEEN } from '../../../components/motion/index.js';
import PayBrandMark from '../../../components/PayBrandMark.jsx';
import { walletOf } from '../../../components/payThemes.js';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Badge, Button, buttonClass, cx, EmptyState, Icon3D, Input, Money, toast } from '../../../components/ui/index.js';
import { errorCode, errorMessage, fieldErrors } from '../../../lib/errors.js';
import { formatDateTime, formatDay } from '../../../lib/format.js';
import { formatTaka } from '../../../lib/money.js';
import { CONTACT } from '../../marketing/site.js';
import { useSubmitPayment } from './api.js';
import { daysUntil, isBdMobile, isTrxId, normalizeSender, normalizeTrx, periodState, renewalPrice, restaurantIdsFor, ticked } from './payHelpers.js';
import RenewalChecklist from './RenewalChecklist.jsx';

// What each state of the paid period looks like: the tinted strip with the one sentence that says what to do, and the colour of the days-left figure.
const STATE = {
  ok: { strip: 'bg-success-bg text-success', figure: 'text-text', bar: 'bg-success' },
  soon: { strip: 'bg-warning-bg text-warning', figure: 'text-warning', bar: 'bg-warning' },
  expired: { strip: 'bg-danger-bg text-danger', figure: 'text-danger', bar: 'bg-danger' },
  never: { strip: 'bg-surface-2 text-text-2', figure: 'text-text', bar: 'bg-border' },
};
const STEPS = 10; // the bar shows the paid period (30 days) in ten steps of three days

/**
 * Plan, how long the paid period still runs (or how long ago it ended) and what to do about it (D82: no picture, a plain card).
 * While the period runs, `onToggle` adds one button that opens the payment area to extend it; once it is short or over, the payment
 * area is simply open below and there is no button.
 */
export function StatusCard({ data, now, periodDays = 30, canExtend = false, extendOpen = false, onToggle, extendId }) {
  const { t } = useTranslation();
  const state = periodState(data.paidUntil, now);
  const look = STATE[state];
  const left = data.paidUntil ? daysUntil(data.paidUntil, now) : 0;
  const ago = Math.floor((now - Date.parse(data.paidUntil)) / 86_400_000);
  const days = state === 'expired' ? ago : left;
  const filled = state === 'expired' || state === 'never' ? 0 : Math.min(STEPS, Math.max(1, Math.ceil((Math.max(left, 0) / periodDays) * STEPS)));

  return (
    <SoftCard elevate="lg" innerClassName="space-y-5 p-5 md:p-7" data-testid="subscription-status" data-state={state}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-60 space-y-2">
          <p className="flex flex-wrap items-center gap-2 text-sm text-text-2">
            {t('ops.subscription.planLabel')}
            <Badge tone="brand" className="px-3 py-1 text-sm">
              {t(`ops.subscription.plan.${data.plan}`, { defaultValue: data.plan })}
            </Badge>
          </p>
          <h2 className="type-title text-text">{t(`ops.subscription.status.${state}`)}</h2>
          {data.paidUntil && (
            <p className="type-meta">
              {t('ops.subscription.status.until')}: <span className="font-medium text-text">{formatDay(data.paidUntil)}</span>
            </p>
          )}
        </div>
        {data.paidUntil && (
          <div className="flex items-baseline gap-2 sm:block sm:shrink-0 sm:text-right">
            {state === 'expired' && days < 1 ? (
              <p className="type-heading text-danger">{t('ops.subscription.status.today')}</p>
            ) : (
              <>
                <AnimatedNumber value={Math.max(days, 0)} className={cx('block type-stat-lg', look.figure)} />
                <p className="text-sm text-text-2">
                  {t('ops.subscription.status.daysUnit', { count: Math.max(days, 0) })} {t(state === 'expired' ? 'ops.subscription.status.ago' : 'ops.subscription.status.left')}
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {data.paidUntil && (
        <div aria-hidden="true" className="flex gap-1.5">
          {Array.from({ length: STEPS }, (_, n) => (
            <span key={n} className={cx('h-2 flex-1 rounded-full', n < filled ? look.bar : 'bg-surface-2')} />
          ))}
        </div>
      )}

      <p className={cx('rounded-xl px-4 py-3 text-base font-medium', look.strip)}>{t(`ops.subscription.status.${state}Body`)}</p>

      {canExtend && (
        <Button variant={extendOpen ? 'secondary' : 'primary'} size="lg" aria-expanded={extendOpen} aria-controls={extendId} onClick={onToggle} className="w-full sm:w-auto">
          {t(extendOpen ? 'ops.subscription.extend.hide' : 'ops.subscription.extend.show')}
        </Button>
      )}
    </SoftCard>
  );
}

/**
 * D85: the free plan's monthly order limit. `usage` is `{ orders, limit }` from the server (null on a paid plan: nothing is shown).
 * The bar turns amber from 80% and red when the limit is reached, and the card says what happens and how to lift it.
 */
export function UsageCard({ usage }) {
  const { t } = useTranslation();
  if (!usage) return null;
  const share = Math.min(1, usage.orders / usage.limit);
  const full = usage.orders >= usage.limit;
  const near = !full && share >= 0.8;
  const tone = full ? 'bg-danger' : near ? 'bg-warning' : 'bg-success';
  return (
    <SoftCard innerClassName="space-y-4 p-5 md:p-6" data-testid="subscription-usage" data-full={full ? 'true' : 'false'}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="type-heading">{t('ops.subscription.usage.title')}</h2>
        <p className="type-stat-lg tabular-nums" aria-label={t('ops.subscription.usage.of', { used: usage.orders, limit: usage.limit })}>
          <AnimatedNumber value={usage.orders} className="type-stat-lg" /> <span className="text-text-2">/ {usage.limit}</span>
        </p>
      </div>
      <div aria-hidden="true" className="flex gap-1.5">
        {Array.from({ length: STEPS }, (_, n) => (
          <span key={n} className={cx('h-2 flex-1 rounded-full', n < Math.ceil(share * STEPS) ? tone : 'bg-surface-2')} />
        ))}
      </div>
      <p className="text-sm text-text-2">{t('ops.subscription.usage.hint', { limit: usage.limit })}</p>
      {(full || near) && (
        <p className={cx('rounded-xl px-4 py-3 text-base font-medium', full ? 'bg-danger-bg text-danger' : 'bg-warning-bg text-warning')}>
          {t(full ? 'ops.subscription.usage.full' : 'ops.subscription.usage.near')}
        </p>
      )}
    </SoftCard>
  );
}

/**
 * Panel header: the title with what the fee is for, and the amount large; while a site offer runs the regular price is struck through and the offer's end is named.
 * For a group renewal (D76) `group` is `renewalPrice(...)`: the amount is the total, a line under it says `n x fee = total`, and the struck price is the regular
 * price times n (offer) or the plain sum (package).
 */
export function FeeHeader({ fee, periodDays, group, heading = 'ops.subscription.extend.title' }) {
  const { t } = useTranslation();
  const offer = fee.offer;
  const amount = group ? group.total : fee.amountPaisa;
  const was = offer ? fee.regularPaisa * (group ? group.count : 1) : group?.packageApplied ? group.plain : 0;
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h2 className="type-heading text-text">{t(heading)}</h2>
        <p className="type-meta">{t('ops.subscription.pay.period', { count: periodDays })}</p>
      </div>
      <div className="sm:text-right">
        {was > amount && (
          <p className="flex flex-wrap items-center gap-2 sm:justify-end">
            <s className="text-lg tabular-nums text-text-2" aria-label={t('ops.subscription.pay.wasPrice', { price: formatTaka(was) })}>
              {formatTaka(was)}
            </s>
            {offer && (
              <Badge tone="success" className="px-3 py-1 text-sm">
                {t('ops.subscription.pay.save', { amount: formatTaka(Math.max(was - amount, 0)) })}
              </Badge>
            )}
          </p>
        )}
        <p className="sr-only">{t('ops.subscription.pay.feeLabel')}</p>
        <p className="text-5xl font-bold leading-normal text-text" data-testid="fee-total">
          <Money paisa={amount} />
        </p>
        {group && group.count > 0 && (
          <p className="text-sm text-text-2 tabular-nums" data-testid="fee-formula">
            {t('ops.subscription.group.formula', { count: group.count, fee: formatTaka(fee.amountPaisa), total: formatTaka(group.plain) })}
          </p>
        )}
        {offer && (
          <p className="flex items-center gap-2 text-sm font-medium text-text sm:justify-end">
            <Icon3D name="tag" size="sm" />
            {t('ops.subscription.pay.offerEnds', { date: formatDateTime(offer.endsAt) })}
          </p>
        )}
      </div>
    </div>
  );
}

/** The number to send the money to: the biggest thing in the panel, with a copy button; or, when the server has no number, the line that says to contact us. */
export function PayNumber({ number, method }) {
  const { t } = useTranslation();
  const look = walletOf(method);
  if (!number) {
    return (
      <div role="status" className="space-y-3 rounded-2xl border border-warning/30 bg-warning-bg p-4 md:p-5">
        <p className="flex items-center gap-3 type-subheading text-text">
          <Icon3D name="warning" size="lg" />
          {t('ops.subscription.notConfigured.title')}
        </p>
        <p className="text-base text-text">{t('ops.subscription.notConfigured.body')}</p>
        {/* Not /contact: a signed-in owner is sent from every public page to the dashboard (D82). */}
        {CONTACT && (
          <a
            href={`https://wa.me/${CONTACT}?text=${encodeURIComponent(t('ops.subscription.notConfigured.message'))}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ variant: 'secondary', size: 'lg' })}
          >
            {t('ops.subscription.notConfigured.contact')}
          </a>
        )}
      </div>
    );
  }
  return (
    <div className={cx('flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl p-4 transition-ui duration-300 md:p-5', look.soft)}>
      <div className="min-w-0">
        <p className={cx('type-label transition-ui duration-300', look.ink)}>{t('ops.subscription.pay.number')}</p>
        <p dir="ltr" data-testid="pay-number" className="text-4xl font-bold leading-normal tabular-nums text-text">
          {number}
        </p>
      </div>
      <CopyButton className="w-full sm:w-auto" size="lg" value={number} label={t('ops.subscription.pay.copy')} copiedLabel={t('ops.subscription.pay.copied')} />
    </div>
  );
}

/** Which wallet to pay with: two big radio cards, both always visible (never a dropdown). The native radios give the arrow keys; a ring slides to the chosen card. */
function MethodChoice({ methods, value, onChange }) {
  const { t } = useTranslation();
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 type-label text-text">{t('ops.subscription.pay.method')}</legend>
      <div role="radiogroup" aria-label={t('ops.subscription.pay.method')} className="grid gap-3 sm:grid-cols-2">
        {methods.map((method) => {
          const look = walletOf(method);
          const on = value === method;
          const name = t(`ops.subscription.pay.${method}`, { defaultValue: method });
          return (
            <label key={method} className="relative block cursor-pointer">
              <input type="radio" name="method" value={method} checked={on} onChange={() => onChange(method)} className="peer sr-only" />
              <span
                className={cx(
                  'relative flex min-h-20 items-center gap-4 rounded-2xl border-2 p-3 pr-4 transition-ui active:translate-y-px peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus',
                  on ? cx('border-transparent shadow-sm', look.fill) : cx(look.soft, look.edgeSoft, 'hover:shadow-sm'),
                )}
              >
                <PayBrandMark method={method} name={name} size="lg" eager />
                <span className="min-w-0 flex-1">
                  <span className={cx('block type-subheading transition-ui duration-300', on ? 'text-inherit' : look.ink)}>{name}</span>
                  <span className={cx('block text-sm transition-ui duration-300', on ? 'opacity-90' : 'text-text-2')}>{t(`ops.subscription.pay.walletHint.${method}`, { defaultValue: '' })}</span>
                </span>
                <span aria-hidden="true" className={cx('flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-ui', on ? 'border-transparent bg-logo-plate' : cx('bg-bg', look.edgeSoft))}>
                  <AnimatePresence initial={false}>
                    {on && (
                      <m.span key="check" initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }} transition={SPRING} className="flex">
                        <Check className={cx('size-4', look.ink)} strokeWidth={3} />
                      </m.span>
                    )}
                  </AnimatePresence>
                </span>
                {on && <m.span layoutId="wallet-ring" transition={SPRING} aria-hidden="true" className={cx('pointer-events-none absolute -inset-0.5 rounded-2xl border-2', look.edge)} />}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** The three steps for the chosen wallet, side by side from md up. The numerals take the wallet's colour. */
function Steps({ method, amount }) {
  const { t } = useTranslation();
  const look = walletOf(method);
  return (
    <m.ol key={method} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={TWEEN} className="grid gap-4 md:grid-cols-3 md:gap-0">
      {['1', '2', '3'].map((n) => (
        <li key={n} className="flex items-start gap-3 md:border-l md:border-border-soft md:px-5 md:first:border-l-0 md:first:pl-0 md:last:pr-0">
          <span aria-hidden="true" className={cx('w-8 shrink-0 text-4xl font-bold leading-none tabular-nums transition-ui duration-300', look.ink)}>
            {n}
          </span>
          <p className="min-w-0 flex-1 text-base font-medium text-text">{t(`ops.subscription.pay.howto.${method}.${n}`, { amount, defaultValue: '' })}</p>
        </li>
      ))}
    </m.ol>
  );
}

/** TrxID and the number it was sent from. The amount is never sent: the server takes the current fee (times the locations, D76). `none`: no location ticked, so no submit. */
export function PayForm({ method, locked, restaurantIds, none = false }) {
  const { t } = useTranslation();
  const submit = useSubmitPayment();
  const [trxId, setTrxId] = useState('');
  const [sender, setSender] = useState('');
  const [errors, setErrors] = useState({});
  const trxRef = useRef(null);
  const senderRef = useRef(null);

  function onSubmit(e) {
    e.preventDefault();
    const found = {};
    if (!isTrxId(trxId)) found.trxId = t('ops.subscription.pay.errTrx');
    if (!isBdMobile(sender)) found.senderNumber = t('ops.subscription.pay.errSender');
    setErrors(found);
    if (Object.keys(found).length) {
      (found.trxId ? trxRef : senderRef).current?.focus(); // the first wrong field gets the cursor
      return;
    }
    submit.mutate(
      { method, trxId, senderNumber: sender, ...(restaurantIds ? { restaurantIds } : {}) },
      {
        onSuccess: () => toast.success(t('ops.subscription.pay.submitted')),
        onError: (err) => {
          if (errorCode(err) === 'DUPLICATE') return setErrors({ trxId: t('ops.subscription.pay.duplicate') });
          const fields = fieldErrors(err);
          if (fields.trxId || fields.senderNumber) return setErrors({ trxId: fields.trxId, senderNumber: fields.senderNumber });
          return toast.error(errorMessage(t, err));
        },
      },
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label={t('ops.subscription.pay.formLabel')}>
      <fieldset disabled={locked} className="min-w-0 space-y-4 border-0 p-0">
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            ref={trxRef}
            label={t('ops.subscription.pay.trxId')}
            hint={t('ops.subscription.pay.trxHint')}
            value={trxId}
            onChange={(e) => {
              setTrxId(normalizeTrx(e.target.value));
              setErrors((x) => ({ ...x, trxId: undefined }));
            }}
            error={errors.trxId}
            size="lg"
            dir="ltr"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
          />
          <Input
            ref={senderRef}
            label={t('ops.subscription.pay.sender')}
            hint={t('ops.subscription.pay.senderHint')}
            type="tel"
            inputMode="tel"
            value={sender}
            onChange={(e) => {
              setSender(normalizeSender(e.target.value));
              setErrors((x) => ({ ...x, senderNumber: undefined }));
            }}
            error={errors.senderNumber}
            size="lg"
            dir="ltr"
            autoComplete="off"
            required
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 md:flex-nowrap">
          <p className="flex min-w-0 flex-1 basis-64 items-start gap-3 text-sm text-text-2">
            <Icon3D name="lock" size="md" />
            <span>{t('ops.subscription.pay.trust')}</span>
          </p>
          <Button type="submit" variant={method} size="lg" className="w-full md:w-64" loading={submit.isPending} disabled={none}>
            {t('ops.subscription.pay.submit')}
          </Button>
        </div>
        {none && (
          <p role="status" className="text-sm font-medium text-danger" data-testid="renewal-none">
            {t('ops.subscription.group.none')}
          </p>
        )}
        <p className="text-sm text-text-2">{t('common.requiredLegend')}</p>
      </fieldset>
    </form>
  );
}

/** The chosen wallet's panel: a solid band in its colour (logo, the amount to send), then the three steps, the number and the form. Same layout for both; colour and words change (colour transitions, words fade; nothing travels). */
function ThemedPanel({ amountPaisa, payNumber, method, locked, restaurantIds, none }) {
  const { t } = useTranslation();
  const look = walletOf(method);
  const name = t(`ops.subscription.pay.${method}`, { defaultValue: method });
  return (
    <div data-testid="wallet-panel" data-wallet={method} className={cx('overflow-hidden rounded-2xl border bg-surface transition-ui duration-300', look.edgeSoft)}>
      <div className={cx('flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 transition-ui duration-300 md:px-6', look.band)}>
        <div className="flex min-w-0 items-center gap-4">
          <PayBrandMark method={method} name={name} size="md" onBand eager />
          <m.p key={method} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={TWEEN} className="type-heading">
            {t(`ops.subscription.pay.sendVia.${method}`, { defaultValue: name })}
          </m.p>
        </div>
        <p className="flex items-baseline gap-3">
          <span className="text-sm">{t('ops.subscription.pay.sendAmount')}</span>
          <Money paisa={amountPaisa} className="text-3xl font-bold" />
        </p>
      </div>
      <div className="space-y-6 p-4 md:p-6">
        <Steps method={method} amount={formatTaka(amountPaisa)} />
        <PayNumber number={payNumber} method={method} />
        <PayForm method={method} locked={locked} restaurantIds={restaurantIds} none={none} />
      </div>
    </div>
  );
}

/**
 * The whole pay area (A10): amount header, wallet choice, the themed panel; or, once a TrxID is waiting for review, the waiting panel in that wallet's colours.
 * In a group (two or more locations, D76) it opens with the renewal checklist; the amount everywhere is then the price of what is ticked.
 */
export function PayPanel({ data, waiting, locked, now: nowProp, heading }) {
  const [openedAt] = useState(() => Date.now());
  const now = nowProp ?? openedAt;
  const methods = data.methods?.length ? data.methods : ['bkash', 'nagad'];
  const [method, setMethod] = useState(methods[0]);
  const [picked, setPicked] = useState(null); // null = untouched: everything renewable is ticked
  const outlets = data.outlets ?? [];
  const grouped = outlets.length >= 2;
  const ids = grouped ? ticked(outlets, picked) : [];
  const price = grouped ? renewalPrice(data.fee.amountPaisa, outlets, ids, data.package ?? null) : null;
  const amount = price ? price.total : data.fee.amountPaisa;
  return (
    <div className="space-y-5">
      <FeeHeader fee={data.fee} periodDays={data.periodDays} heading={heading} group={grouped && !waiting ? price : undefined} />
      {waiting ? (
        <PendingPanel payment={waiting} />
      ) : (
        <>
          {grouped && <RenewalChecklist outlets={outlets} ticked={ids} now={now} price={price} pkg={data.package ?? null} disabled={locked} onChange={setPicked} />}
          <MethodChoice methods={methods} value={method} onChange={setMethod} />
          <ThemedPanel
            amountPaisa={amount}
            payNumber={data.payNumber}
            method={method}
            locked={locked}
            restaurantIds={grouped ? restaurantIdsFor(outlets, ids) : undefined}
            none={grouped && ids.length === 0}
          />
        </>
      )}
    </div>
  );
}

/** Replaces the form once a submission is waiting for the super admin; wears the colours of the wallet it was paid with. */
export function PendingPanel({ payment }) {
  const { t } = useTranslation();
  const look = walletOf(payment?.method);
  const name = t(`ops.subscription.pay.${payment?.method}`, { defaultValue: '' });
  return (
    <m.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_SOFT}
      role="status"
      data-testid="payment-pending"
      className={cx('overflow-hidden rounded-2xl border bg-surface', look.edgeSoft)}
    >
      <div className={cx('flex items-center gap-4 px-4 py-3 md:px-6', look.band)}>
        <PayBrandMark method={payment?.method} name={name} size="md" onBand eager />
        <p className="type-heading">{name}</p>
      </div>
      <div className="flex flex-col items-center gap-3 p-5 text-center md:p-6">
        <Icon3D name="time" size="2xl" />
        <h3 className="type-heading text-text">{t('ops.subscription.pending.title')}</h3>
        <p className="max-w-md text-base text-text">{t('ops.subscription.pending.body')}</p>
        {payment && (
          <dl className={cx('w-full max-w-sm divide-y divide-border-soft rounded-xl px-4 text-left', look.soft)}>
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-sm text-text-2">{t('ops.subscription.pay.trxId')}</dt>
              <dd dir="ltr" className="break-all font-bold tabular-nums text-text">
                {payment.trxId}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-sm text-text-2">{t('ops.subscription.pay.feeLabel')}</dt>
              <dd className="font-bold text-text">
                <Money paisa={payment.expectedPaisa} />
              </dd>
            </div>
            {coversMany(payment) && (
              <div className="py-2">
                <dt className="text-sm text-text-2">{t('ops.subscription.history.outlets', { count: payment.covers.length })}</dt>
                <dd className="break-words font-medium text-text">{payment.covers.map((c) => c.name).join(', ')}</dd>
              </div>
            )}
          </dl>
        )}
        {payment?.createdAt && <p className="text-sm text-text-2">{t('ops.subscription.pending.sentAt', { date: formatDateTime(payment.createdAt) })}</p>}
      </div>
    </m.div>
  );
}

/** A payment that renews more than one location (D76): `covers` is [{ id, name }]. */
const coversMany = (payment) => (payment?.covers?.length ?? 0) > 1;

const BADGE = { pending: 'warning', confirmed: 'success', rejected: 'danger' };

/** The last payments: amount and method, TrxID, when, a status badge, and the reject reason or the date a confirmed one runs to. */
export function History({ payments }) {
  const { t } = useTranslation();
  if (payments.length === 0) {
    return (
      <EmptyState boxed illustration={<Icon3D name="receipt" size="2xl" />} title={t('ops.subscription.history.emptyTitle')} body={t('ops.subscription.history.emptyBody')} />
    );
  }
  return (
    <ul aria-label={t('ops.subscription.history.label')} className="surface-card divide-y divide-border-soft overflow-hidden">
      {payments.map((p) => (
        <li key={p.id} className="space-y-2 p-4">
          <div className="flex items-center gap-3">
            <PayBrandMark method={p.method} size="sm" decorative />
            <Money paisa={p.expectedPaisa} className="min-w-0 flex-1 type-subheading text-text" />
            <Badge tone={BADGE[p.status] ?? 'neutral'} dot className="px-3 py-1 text-sm">
              {t(`ops.subscription.history.status.${p.status}`, { defaultValue: p.status })}
            </Badge>
          </div>
          <p className="text-sm text-text-2">
            <span>{t(`ops.subscription.pay.${p.method}`, { defaultValue: '' })} · {t('ops.subscription.pay.trxId')}: </span>
            <span dir="ltr" className="break-all font-medium tabular-nums text-text">
              {p.trxId}
            </span>
          </p>
          {coversMany(p) && (
            <p className="text-sm text-text-2">
              <span className="font-medium text-text">{t('ops.subscription.history.outlets', { count: p.covers.length })}</span>: {p.covers.map((c) => c.name).join(', ')}
            </p>
          )}
          {p.createdAt && <p className="type-meta">{t('ops.subscription.history.sentAt', { date: formatDateTime(p.createdAt) })}</p>}
          {p.status === 'rejected' && (p.rejectReason ?? p.reason) && (
            <p className="rounded-xl bg-danger-bg px-3 py-2 text-sm text-danger">{t('ops.subscription.history.reason', { reason: p.rejectReason ?? p.reason })}</p>
          )}
          {p.status === 'confirmed' && p.periodEnd && <p className="text-sm font-medium text-success">{t('ops.subscription.history.covers', { date: formatDay(p.periodEnd) })}</p>}
        </li>
      ))}
    </ul>
  );
}
