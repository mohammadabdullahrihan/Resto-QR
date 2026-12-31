import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BadgeCheck, BellRing, ChefHat, Check, ClipboardCheck, Clock, Utensils, WifiOff } from 'lucide-react';
import { Banner, Button, ConfirmDialog, EmptyState, Illustration, LoadingStatus, Money, Skeleton, StatusChip, buttonClass, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { formatTime } from '../../lib/format.js';
import { realtimeOff } from '../../lib/livePoll.js';
import { useCartStore } from '../../stores/cartStore.js';
import { useCancelOrder, useOrder } from './orderApi.js';
import CallButton from './CallButton.jsx';
import LastOrder from './LastOrder.jsx';
import FeedbackCard from './FeedbackCard.jsx';
import InstallCard from './InstallCard.jsx';
import { useCustomer } from './context.js';
import { getSessionToken } from './session.js';
import Plate from './Plate.jsx';
import { usePageTitle } from './util.js';

const FLOW = ['placed', 'confirmed', 'preparing', 'ready', 'served'];
const AT = { placed: 'placedAt', confirmed: 'confirmedAt', preparing: 'preparingAt', ready: 'readyAt', served: 'servedAt' };
// One icon per stage: the hero tile and the timeline use the same picture, so the eye links them.
const ICON = { placed: Clock, confirmed: ClipboardCheck, preparing: ChefHat, ready: BellRing, served: Utensils, paid: BadgeCheck };
const MAX_STACK = 4; // dish photos in the status card
const REASONS = ['out_of_stock', 'wrong_table', 'duplicate', 'kitchen_closed', 'other'];

/** Live link to this table's room (socket.io is a separate chunk, loaded only here). 'connecting' | 'live' | 'down'. */
function useLiveState(slug, qrToken, orderId, enabled = true) {
  const qc = useQueryClient();
  const socketless = realtimeOff(); // a build without a socket (06 D104): no socket chunk, the page polls
  const [state, setState] = useState(enabled && !socketless ? 'connecting' : 'down');
  useEffect(() => {
    let cancelled = false;
    let close;
    const token = getSessionToken(slug, qrToken);
    // The takeaway link has no live room (it is shared with strangers), so its page just polls.
    if (!token || !enabled || socketless) return undefined;
    import('./liveOrder.js')
      .then((m) => {
        if (cancelled) return;
        close = m.connectTable(token, {
          onState: (s) => !cancelled && setState(s),
          onEvent: (p) => (!p || p.id === orderId) && qc.invalidateQueries({ queryKey: ['orders', 'public', orderId] }),
        });
      })
      .catch(() => !cancelled && setState('down'));
    return () => {
      cancelled = true;
      close?.();
    };
  }, [slug, qrToken, orderId, qc, enabled, socketless]);
  return state;
}

/** Vertical timeline: a coloured dot per stage (done = green tick, now = brand with the stage's icon, later = grey) joined by a line. */
function Timeline({ order }) {
  const { t } = useTranslation();
  const reached = FLOW.indexOf(order.status === 'paid' ? 'served' : order.status);
  return (
    <ol aria-label={t('customer.order.progress')}>
      {FLOW.map((step, i) => {
        const done = i <= reached;
        const now = i === reached && order.status !== 'served' && order.status !== 'paid'; // a finished meal ends on a tick, not a pulse
        const last = i === FLOW.length - 1;
        const at = order[AT[step]];
        const Icon = ICON[step];
        return (
          <li key={step} aria-current={now ? 'step' : undefined} className="flex gap-4">
            <span className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className={`flex size-10 shrink-0 items-center justify-center rounded-full transition-ui ${now ? 'bg-primary text-primary-text elevate-soft animate-ring' : done ? 'bg-success-bg text-success' : 'bg-surface-2 text-text-3'}`}
              >
                {done && !now ? <Check className="size-5" /> : <Icon className="size-5" />}
              </span>
              {!last && <span aria-hidden="true" className={`my-1 min-h-4 w-1 flex-1 rounded-full transition-ui ${i < reached ? 'bg-success' : 'bg-border-soft'}`} />}
            </span>
            <span className={`flex min-w-0 flex-1 items-start gap-2 pt-2 ${last ? '' : 'pb-3'}`}>
              <span className={`flex-1 ${now ? 'text-lg font-bold text-text' : done ? 'text-base text-text' : 'text-base text-text-3'}`}>
                {t(`customer.order.step.${step}`)}
                <span className="sr-only"> {t(done ? 'customer.order.stepDone' : 'customer.order.stepPending')}</span>
              </span>
              {done && at && <span className="text-sm tabular-nums text-text-2">{formatTime(at)}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** C4: where the order is now. Socket updates it live; a 10 s poll takes over whenever the socket is down. */
/**
 * "Ready in about N min": the server's estimate (the longest preparation time among the dishes), counted down from the moment the waiter
 * confirmed. It shows only while the kitchen has the order, and once the time is up it says so plainly instead of showing 0 or a negative.
 */
function EtaLine({ order }) {
  const { t } = useTranslation();
  const counting = order.etaMin != null && ['confirmed', 'preparing'].includes(order.status) && order.confirmedAt;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!counting) return undefined;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [counting]);
  if (!counting) return null;
  const left = order.etaMin - Math.floor((now - new Date(order.confirmedAt).getTime()) / 60_000);
  return (
    <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-brand-soft px-4 py-2 text-base font-medium text-brand-soft-fg motion-safe:animate-pop-in">
      <Clock aria-hidden="true" className="size-5" />
      {left > 0 ? t('customer.order.eta', { count: left }) : t('customer.order.etaSoon')}
    </p>
  );
}

export default function OrderPage() {
  const { t } = useTranslation();
  const { orderId } = useParams();
  const { state: navState } = useLocation();
  const navigate = useNavigate();
  const { base, slug, qrToken, table, byId, restaurant } = useCustomer();
  const takeaway = table.kind === 'takeaway';
  const live = useLiveState(slug, qrToken, orderId, !takeaway);
  const orderQuery = useOrder(orderId, { live: live === 'live' });
  const cancel = useCancelOrder(orderId);
  const [asking, setAsking] = useState(false);
  const order = orderQuery.data;
  usePageTitle(order ? t('customer.order.number', { no: order.orderNo }) : null, restaurant.name);
  // The customer's view of an order carries dish names only: matching them to the live menu gives each line its photo (or the plate tile).
  const byName = useMemo(() => new Map([...byId.values()].map((it) => [it.nameBn, it])), [byId]);

  const menuLink = (
    <Link to={base} className={buttonClass({ variant: 'ghost', className: 'self-start' })}>
      <ArrowLeft aria-hidden="true" className="size-5" />
      {t('customer.order.toMenu')}
    </Link>
  );

  if (!order && orderQuery.isPending) {
    return (
      <LoadingStatus className="space-y-4 p-4">
        <Skeleton className="h-11 w-36" />
        <div className="flex items-center justify-between gap-2">
          <Skeleton className="h-9 w-1/2" />
          <Skeleton className="h-8 w-28 rounded-full" />
        </div>
        <Skeleton className="h-44 w-full rounded-3xl" />
        <Skeleton className="h-72 w-full rounded-3xl" />
      </LoadingStatus>
    );
  }

  if (!order) {
    const notFound = errorCode(orderQuery.error) === 'NOT_FOUND';
    return (
      <div className="flex flex-1 flex-col p-4">
        {menuLink}
        <EmptyState
          as="h1"
          illustration={<Illustration name="search" />}
          title={notFound ? t('customer.order.notFound') : errorMessage(t, orderQuery.error)}
          action={
            notFound ? (
              <Link to={base} className={buttonClass({})}>
                {t('customer.order.toMenu')}
              </Link>
            ) : (
              <Button onClick={() => orderQuery.refetch()}>{t('common.retry')}</Button>
            )
          }
        />
      </div>
    );
  }

  const failed = order.status === 'rejected' || order.status === 'cancelled';
  const active = !failed && order.status !== 'paid';
  const cooking = ['placed', 'confirmed', 'preparing'].includes(order.status);
  const done = order.status === 'served' || order.status === 'paid';
  const HeroIcon = ICON[order.status] ?? Clock;
  // Takeaway words differ only where the counter, not a waiter, is who the guest deals with.
  const words = takeaway && (order.status === 'placed' || order.status === 'served') ? 'customer.takeaway' : 'customer.order';

  function doCancel() {
    cancel.mutate(undefined, {
      onSuccess: () => {
        setAsking(false);
        toast.success(t('customer.order.cancelled'));
      },
      onError: (err) => {
        setAsking(false);
        if (errorCode(err) !== 'TABLE_TOKEN_INVALID') toast.error(errorMessage(t, err));
      },
    });
  }

  // Put the rejected order's lines back in the cart (matched to the live menu by name; the customer view of an order keeps names only, ids stay staff-side).
  function orderAgain() {
    const store = useCartStore.getState();
    store.load(table.id);
    const menu = [...byId.values()];
    let missing = 0;
    for (const line of order.items) {
      const item = menu.find((m) => m.nameBn === line.name);
      const variant = line.variant ? item?.variants.find((v) => v.name === line.variant) : null;
      if (!item || !item.isAvailable || (line.variant && !variant)) {
        missing += 1;
        continue;
      }
      store.add({ menuItemId: item.id, variantId: variant?.id ?? null, qty: line.qty, note: line.note ?? '', name: item.nameBn });
    }
    if (missing) toast.info(t('customer.order.someMissing', { count: missing }));
    navigate(`${base}/cart`);
  }

  return (
    <div className="flex-1 space-y-4 p-4 motion-safe:animate-fade-in">
      {menuLink}

      {live === 'down' && active && !realtimeOff() && (
        <Banner tone="warning">
          <span className="flex items-start gap-2">
            <WifiOff aria-hidden="true" className="mt-1 size-4 shrink-0" />
            {t('customer.order.stale')}
          </span>
        </Banner>
      )}
      {orderQuery.isError && <Banner tone="danger" action={<Button variant="ghost" onClick={() => orderQuery.refetch()}>{t('common.retry')}</Button>}>{errorMessage(t, orderQuery.error)}</Banner>}
      {navState?.priceChanged && <Banner tone="info">{t('customer.order.priceChanged')}</Banner>}

      <div className="flex flex-wrap items-center gap-2">
        <h1 className="flex-1 type-title">{t('customer.order.number', { no: order.orderNo })}</h1>
        <StatusChip status={order.status} />
      </div>

      <section className="surface-soft flex flex-col items-center gap-3 p-6 text-center motion-safe:animate-pop-in">
        {failed ? (
          <Illustration name="sorry" />
        ) : (
          <>
            {order.items.length > 0 && (
              <span aria-hidden="true" className="flex -space-x-4">
                {order.items.slice(0, MAX_STACK).map((line, i) => (
                  <Plate key={i} item={byName.get(line.name)} eager className="size-16" />
                ))}
                {order.items.length > MAX_STACK && (
                  <span className="flex size-16 items-center justify-center rounded-full border-4 border-surface bg-surface-2 text-base font-bold text-text-2 elevate-soft">+{order.items.length - MAX_STACK}</span>
                )}
              </span>
            )}
            <span
              aria-hidden="true"
              className={`-mt-6 flex size-12 items-center justify-center rounded-full ring-4 ring-surface elevate-soft ${done ? 'bg-success-bg text-success' : 'bg-primary text-primary-text'} ${cooking ? 'animate-ring' : ''}`}
            >
              <HeroIcon key={order.status} className="size-6 motion-safe:animate-pop-in" />
            </span>
          </>
        )}
        <div className="min-w-0">
          <p role="status" aria-live="polite" className="text-2xl font-bold">
            {t(`${words}.headline.${order.status}`)}
          </p>
          {!failed && <p className="mt-1 type-meta">{t(`${words}.hint.${order.status}`)}</p>}
          <EtaLine order={order} />
        </div>
      </section>

      {takeaway && !failed && (
        <section aria-labelledby="tk-no" className="rounded-3xl bg-brand-soft p-5 text-center ring-1 ring-brand-edge motion-safe:animate-pop-in">
          <p className="type-meta">{t('customer.takeaway.tokenLabel')}</p>
          <p id="tk-no" className="mt-1 text-5xl font-bold tabular-nums text-brand-soft-fg">#{order.orderNo}</p>
          <p className="mt-2 text-base">{t(order.status === 'paid' ? 'customer.takeaway.paidHint' : done ? 'customer.takeaway.pickUp' : 'customer.takeaway.payAtCounter')}</p>
        </section>
      )}

      {done && <FeedbackCard orderId={order.id} />}

      <InstallCard />

      {order.status === 'rejected' && (
        <div className="rounded-3xl border border-danger bg-danger-bg p-5">
          <p className="text-lg font-bold text-danger">{t('customer.order.rejectedTitle')}</p>
          <p className="mt-1 text-base text-text">{t(`customer.order.reason.${REASONS.includes(order.rejectionReasonCode) ? order.rejectionReasonCode : 'other'}`)}</p>
          {order.rejectionNote && <p className="mt-1 text-base text-text">{order.rejectionNote}</p>}
          <div className="mt-4 flex flex-col gap-2">
            <Button className="w-full" size="lg" onClick={orderAgain}>
              {t('customer.order.orderAgain')}
            </Button>
            {!takeaway && <CallButton type="waiter" size="lg" className="w-full" />}
          </div>
        </div>
      )}
      {!failed && (
        <div className="surface-soft p-5">
          <Timeline order={order} />
        </div>
      )}

      <section className="surface-soft p-5">
        <h2 className="mb-2 type-heading">{t('customer.order.items')}</h2>
        <ul className="divide-y divide-border-soft">
          {order.items.map((line, i) => (
            <li key={i} className="flex items-start gap-3 py-3">
              <span className="relative block size-12 shrink-0">
                <Plate item={byName.get(line.name)} edge="border-2" className="size-full" />
                <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1 text-sm font-bold tabular-nums text-primary-text ring-2 ring-surface">{line.qty}×</span>
              </span>
              <span className="min-w-0 flex-1 pt-1">
                <span className="block break-words text-base font-medium">{line.name}</span>
                {line.variant && <span className="block text-sm text-text-2">{line.variant}</span>}
                {line.note && <span className="block break-words text-sm text-text-2">{line.note}</span>}
              </span>
              <Money paisa={line.lineTotal} className="text-base font-bold" />
            </li>
          ))}
        </ul>
        <dl className="mt-1 space-y-2 border-t border-border-soft pt-3 text-base">
          <div className="flex justify-between">
            <dt className="text-text-2">{t('common.subtotal')}</dt>
            <dd>
              <Money paisa={order.subtotal} />
            </dd>
          </div>
          {order.vat > 0 && (
            <div className="flex justify-between">
              <dt className="text-text-2">{t('common.vat')}</dt>
              <dd>
                <Money paisa={order.vat} />
              </dd>
            </div>
          )}
          {order.serviceCharge > 0 && (
            <div className="flex justify-between">
              <dt className="text-text-2">{t('common.serviceCharge')}</dt>
              <dd>
                <Money paisa={order.serviceCharge} />
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between rounded-2xl bg-brand-soft px-4 py-3 text-xl font-bold ring-1 ring-brand-edge">
            <dt>{t('common.total')}</dt>
            <dd className="text-brand-soft-fg">
              <Money paisa={order.total} />
            </dd>
          </div>
        </dl>
        {order.tableNote && <p className="mt-2 break-words text-sm text-text-2">{order.tableNote}</p>}
      </section>

      <div className="flex flex-col gap-2">
        <Link to={base} className={buttonClass({ variant: 'soft', size: 'lg' })}>
          {t('customer.order.moreOrders')}
        </Link>
        {active && !takeaway && <CallButton type="bill" size="lg" />}
        {order.status === 'placed' && (
          <Button variant="ghost" size="lg" onClick={() => setAsking(true)}>
            {t('customer.order.cancel')}
          </Button>
        )}
      </div>

      {/* The guest's other orders from this table stay one tap away (D107): a second order no longer hides the first. */}
      <LastOrder tableId={table.id} exclude={orderId} heading={t('customer.order.otherOrders')} />

      <ConfirmDialog
        open={asking}
        title={t('customer.order.cancelTitle')}
        body={t('customer.order.cancelBody')}
        confirmLabel={t('customer.order.cancelYes')}
        cancelLabel={t('customer.order.cancelNo')}
        tone="danger"
        busy={cancel.isPending}
        onConfirm={doCancel}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}
