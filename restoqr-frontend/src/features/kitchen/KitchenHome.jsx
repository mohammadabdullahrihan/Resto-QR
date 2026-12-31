import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MonitorCheck, MonitorOff, UtensilsCrossed } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import StaffSoundToggle from '../../components/StaffSoundToggle.jsx';
import { AnimatedList, ListItem } from '../../components/staff/AnimatedList.jsx';
import usePageTitle from '../../components/staff/usePageTitle.js';
import { m, SPRING } from '../../components/motion/index.js';
import { Banner, Button, cx, EmptyState, Illustration, LoadingStatus, Skeleton, toast } from '../../components/ui/index.js';
import { errorMessage, isNetworkError } from '../../lib/errors.js';
import { EVENTS } from '../../lib/events.js';
import { useNewItems, usePolling } from '../../lib/livePoll.js';
import { useSocketEvent } from '../../lib/staffSocket.js';
import { useStaffSound } from '../../lib/staffSound.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useNow } from '../../lib/useNow.js';
import { advanceOrder, markItemReady, useKitchenOrders, useWakeLock, useWithMoves } from './api.js';
import StockDialog from './StockDialog.jsx';
import Ticket from './Ticket.jsx';
import PrintableToken from './PrintableToken.jsx';
import PaperSelect from '../../components/staff/PaperSelect.jsx';
import { getPaper, savePaper } from '../../lib/printPaper.js';

const COLUMNS = ['confirmed', 'preparing', 'ready'];

// Each column has its status colour as a small dot before the title (the title says it in words too). Whole class names so Tailwind sees them.
const COLUMN_DOT = { confirmed: 'bg-info', preparing: 'bg-status-preparing-fg', ready: 'bg-success' };

/** K1: the kitchen display. Follows the user's light/dark choice like every other staff screen; three columns, clear targets, timers that turn amber then red. */
export default function KitchenHome() {
  const { t } = useTranslation();
  usePageTitle(t('pages.kitchen'));
  const qc = useQueryClient();
  const online = useOnline();
  const now = useNow(1000);
  const query = useKitchenOrders();
  const orders = useWithMoves(query.data);
  const wake = useWakeLock();
  const [busy, setBusy] = useState({});
  const [announcement, setAnnouncement] = useState('');
  // Printing a token (D75): the order to print is put on the page (a portal into <body>), then the browser's print dialog opens on the next frame;
  // when it closes the token goes away. The paper is the device's own setting.
  const [paper, setPaper] = useState(getPaper);
  const [tokenOrder, setTokenOrder] = useState(null);
  useEffect(() => {
    if (!tokenOrder) return undefined;
    const clear = () => setTokenOrder(null);
    window.addEventListener('afterprint', clear, { once: true });
    const frame = requestAnimationFrame(() => window.print());
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', clear);
    };
  }, [tokenOrder]);
  const changePaper = (value) => {
    savePaper(value);
    setPaper(value);
  };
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
  // No socket (06 D104): a ticket that appears in the polled board is announced the same way.
  const polling = usePolling();
  useNewItems(query.data, { active: polling, onNew: (o) => o.status === 'confirmed' && onConfirmed({ orderNo: o.orderNo }) });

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
    <section className="mx-auto w-full max-w-7xl">
      <div className="mb-4 flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-48 flex-1">
          <h1 className="text-2xl font-bold">{t('pages.kitchen')}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-text-2">
            {query.isSuccess && <span>{t('kitchen.activeCount', { count: active })}</span>}
            <span className="inline-flex items-center gap-1.5">
              {wake ? <MonitorCheck aria-hidden="true" className="size-4 text-success" /> : <MonitorOff aria-hidden="true" className="size-4 text-warning" />}
              {t(wake ? 'kitchen.wakeOn' : 'kitchen.wakeOff')}
            </span>
          </p>
        </div>
        <PaperSelect value={paper} onChange={changePaper} className="w-44" />
        <Button variant="secondary" onClick={() => setStockOpen(true)}>
          <UtensilsCrossed aria-hidden="true" className="size-5" />
          {t('kitchen.stock.open')}
        </Button>
        <StaffSoundToggle role="kitchen" />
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
                        return (
              <section key={status} aria-labelledby={`kitchen-col-${status}`} className="space-y-4">
                <h2 id={`kitchen-col-${status}`} className="flex items-center gap-2.5 rounded-2xl border-2 border-bezel-edge bg-bezel px-4 py-2.5 text-xl font-bold elevate-soft">
                  <span aria-hidden="true" className={cx('size-3 shrink-0 rounded-full', COLUMN_DOT[status])} />
                  <span className="flex-1">{t(`kitchen.columns.${status}`)}</span>
                  {/* The count pops when it changes (the key restarts the little scale-down). */}
                  <m.span key={list.length} initial={{ scale: 1.3 }} animate={{ scale: 1 }} transition={SPRING} className="min-w-9 rounded-full bg-surface px-2.5 text-center text-lg tabular-nums">
                    {list.length}
                  </m.span>
                </h2>
                {list.length === 0 && <p className="rounded-2xl border-2 border-dashed border-border px-4 py-8 text-center text-base text-text-2">{t('kitchen.columnEmpty')}</p>}
                <AnimatedList as="div" className="space-y-4">
                  {list.map((order, i) => (
                    <ListItem as="div" key={order.id} index={i}>
                      <Ticket order={order} now={now} online={online} busy={busy[order.id]} onAdvance={advance} onItemReady={itemReady} onPrint={setTokenOrder} />
                    </ListItem>
                  ))}
                </AnimatedList>
              </section>
            );
          })}
        </div>
      )}
      {tokenOrder && <PrintableToken order={tokenOrder} paper={paper} />}
    </section>
  );
}

/** Three columns of ticket-shaped placeholders: the board keeps its layout while the first answer is on its way. */
function BoardSkeleton() {
  return (
    <LoadingStatus className="grid gap-4 lg:grid-cols-3">
      {COLUMNS.map((c) => (
        <div key={c} className="space-y-3">
          <Skeleton className="h-12 w-full rounded-2xl" />
          <div aria-hidden="true" className="space-y-3 rounded-2xl border border-border-soft bg-surface p-4 elevate-soft">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-3/4" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
      ))}
    </LoadingStatus>
  );
}
