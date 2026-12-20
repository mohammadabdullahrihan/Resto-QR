import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BadgeCheck, BellRing, Ban, ChefHat, Check, ClipboardCheck, Clock, Utensils, WifiOff, XCircle } from 'lucide-react';
import { Banner, Button, Card, ConfirmDialog, EmptyState, IconTile, Illustration, LoadingStatus, Money, Skeleton, StatusChip, buttonClass, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { formatTime } from '../../lib/format.js';
import { useCartStore } from '../../stores/cartStore.js';
import { useCancelOrder, useOrder } from './api.js';
import CallButton from './CallButton.jsx';
import { useCustomer } from './context.js';
import { getSessionToken } from './session.js';

const FLOW = ['placed', 'confirmed', 'preparing', 'ready', 'served'];
const AT = { placed: 'placedAt', confirmed: 'confirmedAt', preparing: 'preparingAt', ready: 'readyAt', served: 'servedAt' };
// One icon per stage: the hero tile and the timeline use the same picture, so the eye links them.
const ICON = { placed: Clock, confirmed: ClipboardCheck, preparing: ChefHat, ready: BellRing, served: Utensils, paid: BadgeCheck, rejected: XCircle, cancelled: Ban };
const REASONS = ['out_of_stock', 'wrong_table', 'duplicate', 'kitchen_closed', 'other'];

/** Live link to this table's room (socket.io is a separate chunk, loaded only here). 'connecting' | 'live' | 'down'. */
function useLiveState(slug, qrToken, orderId) {
  const qc = useQueryClient();
  const [state, setState] = useState('connecting');
  useEffect(() => {
    let cancelled = false;
    let close;
    const token = getSessionToken(slug, qrToken);
    if (!token) return undefined;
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
  }, [slug, qrToken, orderId, qc]);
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
        const now = i === reached;
        const last = i === FLOW.length - 1;
        const at = order[AT[step]];
        const Icon = ICON[step];
        return (
          <li key={step} aria-current={now ? 'step' : undefined} className="flex gap-3">
            <span className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className={`flex size-10 shrink-0 items-center justify-center rounded-full ${now ? 'bg-gradient-brand text-primary-text shadow-glow' : done ? 'bg-success-bg text-success' : 'bg-surface-2 text-text-3'}`}
              >
                {done && !now ? <Check className="size-5" /> : <Icon className="size-5" />}
              </span>
              {!last && <span aria-hidden="true" className={`my-1 min-h-4 w-1 flex-1 rounded-full ${i < reached ? 'bg-success' : 'bg-border-soft'}`} />}
            </span>
            <span className={`flex min-w-0 flex-1 items-start gap-2 pt-2 ${last ? '' : 'pb-3'}`}>
              <span className={`flex-1 text-base ${now ? 'font-bold text-text' : done ? 'text-text' : 'text-text-3'}`}>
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
export default function OrderPage() {
  const { t } = useTranslation();
  const { orderId } = useParams();
  const { state: navState } = useLocation();
  const navigate = useNavigate();
  const { base, slug, qrToken, table, byId } = useCustomer();
  const live = useLiveState(slug, qrToken, orderId);
  const orderQuery = useOrder(orderId, { live: live === 'live' });
  const cancel = useCancelOrder(orderId);
  const [asking, setAsking] = useState(false);
  const order = orderQuery.data;

  const menuLink = (
    <Link to={base} className={buttonClass({ variant: 'ghost', className: 'self-start' })}>
      <ArrowLeft aria-hidden="true" className="size-5" />
      {t('customer.order.toMenu')}
    </Link>
  );

  if (!order && orderQuery.isPending) {
    return (
      <LoadingStatus className="space-y-3 p-4">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </LoadingStatus>
    );
  }

  if (!order) {
    const notFound = errorCode(orderQuery.error) === 'NOT_FOUND';
    return (
      <div className="flex flex-1 flex-col p-4">
        {menuLink}
        <EmptyState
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
    <div className="flex-1 space-y-4 p-4">
      {menuLink}

      {live === 'down' && active && (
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

      <Card variant={failed ? 'flat' : 'tinted'} className="flex items-center gap-4">
        <IconTile icon={ICON[order.status] ?? Clock} size="lg" solid={!failed} tone={failed ? 'danger' : 'brand'} className={cooking ? 'motion-safe:animate-pulse' : undefined} />
        <div className="min-w-0 flex-1">
          <p role="status" aria-live="polite" className="type-heading">
            {t(`customer.order.headline.${order.status}`)}
          </p>
          {!failed && <p className="type-meta text-brand-soft-fg">{t(`customer.order.hint.${order.status}`)}</p>}
        </div>
      </Card>

      {order.status === 'rejected' && (
        <Card className="border-danger bg-danger-bg">
          <p className="text-lg font-bold text-danger">{t('customer.order.rejectedTitle')}</p>
          <p className="mt-1 text-base text-text">{t(`customer.order.reason.${REASONS.includes(order.rejectionReasonCode) ? order.rejectionReasonCode : 'other'}`)}</p>
          {order.rejectionNote && <p className="mt-1 text-base text-text">{order.rejectionNote}</p>}
          <Button className="mt-3 w-full" size="lg" onClick={orderAgain}>
            {t('customer.order.orderAgain')}
          </Button>
        </Card>
      )}
      {order.status === 'cancelled' && (
        <Card>
          <p className="text-lg font-medium">{t('customer.order.cancelledTitle')}</p>
        </Card>
      )}
      {!failed && (
        <Card variant="raised">
          <Timeline order={order} />
        </Card>
      )}

      <Card>
        <h2 className="mb-2 type-subheading">{t('customer.order.items')}</h2>
        <ul className="divide-y divide-border-soft">
          {order.items.map((line, i) => (
            <li key={i} className="flex items-start gap-3 py-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft-2 text-sm font-bold tabular-nums text-brand-soft-fg">{line.qty}×</span>
              <span className="min-w-0 flex-1">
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
          <div className="flex items-center justify-between rounded-xl bg-gradient-soft px-3 py-2 text-xl font-bold">
            <dt>{t('common.total')}</dt>
            <dd className="text-brand-soft-fg">
              <Money paisa={order.total} />
            </dd>
          </div>
        </dl>
        {order.tableNote && <p className="mt-2 break-words text-sm text-text-2">{order.tableNote}</p>}
      </Card>

      <div className="flex flex-col gap-2">
        <Link to={base} className={buttonClass({ variant: 'soft', size: 'lg' })}>
          {t('customer.order.moreOrders')}
        </Link>
        {active && <CallButton type="bill" size="lg" />}
        {order.status === 'placed' && (
          <Button variant="ghost" size="lg" onClick={() => setAsking(true)}>
            {t('customer.order.cancel')}
          </Button>
        )}
      </div>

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
