import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BellRing, ChefHat, CheckCheck, Flame, MonitorCheck, MonitorOff, UtensilsCrossed } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import StaffSoundToggle from '../../components/StaffSoundToggle.jsx';
import { Banner, Button, cx, EmptyState, IconTile, Illustration, LoadingStatus, Skeleton, toast } from '../../components/ui/index.js';
import { errorMessage, isNetworkError } from '../../lib/errors.js';
import { EVENTS } from '../../lib/events.js';
import { useSocketEvent } from '../../lib/staffSocket.js';
import { useStaffSound } from '../../lib/staffSound.js';
import { forceTheme } from '../../lib/theme.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useNow } from '../../lib/useNow.js';
import { advanceOrder, markItemReady, useKitchenOrders, useWakeLock, useWithMoves } from './api.js';
import StockDialog from './StockDialog.jsx';
import Ticket from './Ticket.jsx';

const COLUMNS = ['confirmed', 'preparing', 'ready'];

// Each column has its own icon and accent (the title says it in words too). Whole class names so Tailwind sees them.
const COLUMN_LOOK = {
  confirmed: { Icon: BellRing, tone: 'info', bar: 'border-info' },
  preparing: { Icon: Flame, tone: 'violet', bar: 'border-status-preparing-fg' },
  ready: { Icon: CheckCheck, tone: 'success', bar: 'border-success' },
};

/** K1: the kitchen display. Always dark, three columns, big targets, timers that turn amber then red. */
export default function KitchenHome() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const online = useOnline();
  const now = useNow(1000);
  const query = useKitchenOrders();
  const orders = useWithMoves(query.data);
  const wake = useWakeLock();
  const [busy, setBusy] = useState({});
  const [announcement, setAnnouncement] = useState('');
  const [stockOpen, setStockOpen] = useState(false);
  const offline = query.fetchStatus === 'paused' || (query.isError && isNetworkError(query.error));

  // The board is looked at from across the kitchen: a new ticket is announced in the live region and, if the cook turned
  // sound on, with a short tone (different from the waiter's chime; silent until the toggle was pressed).
  const onConfirmed = useCallback(
    (p) => {
      useStaffSound.getState().notify('kitchen');
      if (p?.orderNo != null) setAnnouncement(t('kitchen.announceNew', { orderNo: p.orderNo }));
    },
    [t],
  );
  useSocketEvent(EVENTS.ORDER_CONFIRMED, onConfirmed);

  // The board is always dark, whatever the user's preference; released when leaving the screen.
  useEffect(() => forceTheme('dark'), []);

  async function advance(order) {
    if (busy[order.id]) return;
    setBusy((b) => ({ ...b, [order.id]: true }));
    try {
      const result = await advanceOrder(qc, order);
      if (result === 'queued') toast.info(t('kitchen.queuedToast'));
      else toast.success(t(order.status === 'confirmed' ? 'kitchen.startedToast' : 'kitchen.readyToast', { orderNo: order.orderNo }));
    } catch (err) {
      toast.error(errorMessage(t, err)); // ORDER_STATE_INVALID → "অর্ডারের অবস্থা বদলে গেছে"; the list is refetched
    } finally {
      setBusy((b) => ({ ...b, [order.id]: false }));
    }
  }

  async function itemReady(order, item) {
    try {
      await markItemReady(qc, order.id, item.id);
    } catch (err) {
      toast.error(errorMessage(t, err));
    }
  }

  const byColumn = (status) => (orders ?? []).filter((o) => o.status === status).sort((a, b) => new Date(a.confirmedAt ?? a.placedAt) - new Date(b.confirmedAt ?? b.placedAt));

  const active = (orders ?? []).length;

  return (
    <section data-surface="kds" className="min-h-screen-dvh rounded-2xl p-4">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-kds-ticket p-4 shadow-md ring-1 ring-kds-edge">
        <IconTile icon={ChefHat} size="lg" solid />
        <div className="min-w-48 flex-1">
          <h1 className="text-kds font-bold">{t('pages.kitchen')}</h1>
          {query.isSuccess && <p className="text-lg text-text-2">{t('kitchen.activeCount', { count: active })}</p>}
        </div>
        <Button variant="secondary" size="kds" onClick={() => setStockOpen(true)}>
          <UtensilsCrossed aria-hidden="true" className="size-6" />
          <span className="text-xl sm:text-kds">{t('kitchen.stock.open')}</span>
        </Button>
        <StaffSoundToggle role="kitchen" size="kds" />
        <p className="inline-flex items-center gap-2 rounded-full bg-kds-ticket-2 px-3 py-1 text-base text-on-board">
          {wake ? <MonitorCheck aria-hidden="true" className="size-5 text-timer-ok" /> : <MonitorOff aria-hidden="true" className="size-5 text-timer-warn" />}
          {t(wake ? 'kitchen.wakeOn' : 'kitchen.wakeOff')}
        </p>
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>

      <StockDialog open={stockOpen} onClose={() => setStockOpen(false)} />

      {(query.isError || offline) && (
        <Banner tone={offline ? 'warning' : 'danger'} className="mb-4" action={<Button variant="secondary" onClick={() => query.refetch()}>{t('common.retry')}</Button>}>
          {offline ? t('errors.NETWORK') : errorMessage(t, query.error)}
        </Banner>
      )}

      {query.isPending && <BoardSkeleton />}

      {query.isSuccess && !orders.length && (
        <EmptyState boxed illustration={<Illustration name="plate" />} title={t('kitchen.empty')} body={t('kitchen.emptyBody')} />
      )}

      {orders?.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {COLUMNS.map((status) => {
            const list = byColumn(status);
            const { Icon, tone, bar } = COLUMN_LOOK[status];
            return (
              <section key={status} aria-labelledby={`kds-col-${status}`} className="space-y-4">
                <h2 id={`kds-col-${status}`} className={cx('flex items-center gap-3 rounded-2xl border-b-4 bg-kds-ticket-2 px-4 py-3 text-kds font-bold shadow-sm', bar)}>
                  <IconTile icon={Icon} tone={tone} size="md" />
                  <span className="flex-1">{t(`kitchen.columns.${status}`)}</span>
                  <span className="min-w-12 rounded-full bg-kds-board px-3 text-center text-kds tabular-nums">{list.length}</span>
                </h2>
                {list.length === 0 && <p className="rounded-2xl border border-dashed border-kds-edge px-4 py-8 text-center text-lg text-text-2">{t('kitchen.columnEmpty')}</p>}
                {list.map((order) => (
                  <Ticket key={order.id} order={order} now={now} online={online} busy={busy[order.id]} onAdvance={advance} onItemReady={itemReady} />
                ))}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Three columns of ticket-shaped placeholders: the board keeps its layout while the first answer is on its way. */
function BoardSkeleton() {
  return (
    <LoadingStatus className="grid gap-4 lg:grid-cols-3">
      {COLUMNS.map((c) => (
        <div key={c} className="space-y-4">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <div aria-hidden="true" className="space-y-3 rounded-2xl bg-kds-ticket p-4 ring-1 ring-kds-edge">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-3/4" />
            <Skeleton className="h-16 w-full" />
          </div>
        </div>
      ))}
    </LoadingStatus>
  );
}
