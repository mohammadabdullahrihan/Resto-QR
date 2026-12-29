import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Armchair, Bell, ChevronRight, CircleHelp, Plus, Receipt, ShoppingBag, Utensils } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { tableTitle } from '../../lib/tableTitle.js';
import PageHeader from '../../components/PageHeader.jsx';
import { m, SPRING, Stagger, StaggerItem } from '../../components/motion/index.js';
import { Banner, Button, buttonClass, cx, EmptyState, Illustration, LoadingStatus, Money, Sheet, Skeleton, StatusChip } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';
import { elapsedSeconds } from '../../lib/format.js';
import { useNow } from '../../lib/useNow.js';
import { TileSkeletonGrid } from './CardSkeleton.jsx';
import { useCalls, useSession, useSessions, useTables } from './api.js';
import CallList from './CallList.jsx';
import { isOffline } from './isOffline.js';
import OfflineNotice from './OfflineNotice.jsx';
import { itemCount } from './orderUtils.js';
import { useServeAction } from './useServe.js';

// Priority: a bill request outranks a call, which outranks "has an open session", which outranks free.
// `unknown` is for when the sessions could not be loaded: a table is never shown as free on a guess.
// Every state has its own icon and words; the tint is only a hint (03 §1.4). Whole class names so Tailwind sees them.
// Text on a tint is text-text (text-2 is only checked on the neutral surfaces); the state word carries the state colour.
const STATES = {
  bill: { Icon: Receipt, tile: 'border-info bg-info-bg', label: 'text-info', pill: 'border-info bg-info-bg text-info' },
  call: { Icon: Bell, tile: 'border-warning bg-warning-bg', label: 'text-warning', pill: 'border-warning bg-warning-bg text-warning' },
  occupied: { Icon: Utensils, tile: 'border-success bg-success-bg', label: 'text-success', pill: 'border-success bg-success-bg text-success' },
  free: { Icon: Armchair, tile: 'border-border bg-surface', label: 'text-text-2', pill: 'border-border bg-surface text-text-2' },
  unknown: { Icon: CircleHelp, tile: 'border-dashed border-border-strong bg-surface', label: 'text-text-2', pill: 'border-dashed border-border-strong bg-surface text-text-2' },
};

/** W4: every table at a glance, the open calls, and (tap a table) the orders of its current session. */
export default function TablesPage() {
  const { t } = useTranslation();
  const now = useNow(1000);
  const tables = useTables();
  const sessions = useSessions();
  const calls = useCalls('open');
  const [openId, setOpenId] = useState(null);

  const sessionsKnown = sessions.data !== undefined; // stale data from before a failed refetch still counts
  const rows = useMemo(() => {
    const bySession = new Map((sessions.data ?? []).map((s) => [s.tableId, s]));
    const callsBy = new Map();
    for (const c of calls.data ?? []) callsBy.set(c.tableId, { ...callsBy.get(c.tableId), [c.type]: true });
    return (tables.data?.items ?? []).map((tb) => {
      const session = bySession.get(tb.id);
      const call = callsBy.get(tb.id) ?? {};
      const bill = session?.status === 'billing' || !!call.bill;
      const state = bill ? 'bill' : call.waiter ? 'call' : session ? 'occupied' : sessionsKnown ? 'free' : 'unknown';
      return { table: tb, session, state, bill, call: !!call.waiter };
    });
  }, [tables.data, sessions.data, sessionsKnown, calls.data]);

  const selected = rows.find((r) => r.table.id === openId);
  const counts = rows.reduce((acc, r) => ({ ...acc, [r.state]: (acc[r.state] ?? 0) + 1 }), {});

  return (
    <section>
      <PageHeader title={t('waiter.tables.title')} />

      {(calls.data?.length ?? 0) > 0 && (
        <div className="mb-6">
          <h2 className="mb-3 type-heading">{t('waiter.calls.title')}</h2>
          <CallList query={calls} now={now} />
        </div>
      )}

      {isOffline(sessions) && <OfflineNotice query={sessions} className="mb-3" />}
      {sessions.isError && !isOffline(sessions) && (
        <Banner
          tone="danger"
          className="mb-3"
          action={
            <Button variant="secondary" onClick={() => sessions.refetch()}>
              {t('common.retry')}
            </Button>
          }
        >
          {errorMessage(t, sessions.error)}
        </Banner>
      )}

      <ul className="mb-4 flex flex-wrap gap-2" aria-label={t('waiter.tables.legend')}>
        {Object.entries(STATES)
          .filter(([key]) => key !== 'unknown' || !sessionsKnown)
          .map(([key, { Icon, pill }]) => (
            <li key={key} className={cx('inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium', pill)}>
              <Icon aria-hidden="true" className="size-4" />
              {t(`waiter.tables.state.${key}`)}
              {rows.length > 0 && <span className="tabular-nums">{counts[key] ?? 0}</span>}
            </li>
          ))}
      </ul>

      {tables.isPending || sessions.isPending ? (
        <TileSkeletonGrid />
      ) : tables.isError ? (
        <Banner
          tone="danger"
          action={
            <Button variant="secondary" onClick={() => tables.refetch()}>
              {t('common.retry')}
            </Button>
          }
        >
          {errorMessage(t, tables.error)}
        </Banner>
      ) : rows.length === 0 ? (
        <EmptyState icon={Armchair} illustration={<Illustration name="table" />} title={t('waiter.manual.noTables')} />
      ) : (
        <Stagger as="ul" inView={false} gap={0.03} className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map(({ table, session, state }) => {
            const { Icon, tile, label } = STATES[state];
            return (
              <StaggerItem as="li" key={table.id}>
                <m.button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setOpenId(table.id)}
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.97 }}
                  transition={SPRING}
                  className={cx('flex min-h-32 w-full flex-col items-start gap-1 rounded-3xl border-2 p-4 text-left elevate-soft transition-ui', tile)}
                >
                  <span className="block w-full min-w-0">
                    <span className="block truncate type-title text-text">{table.label}</span>
                    {table.section && <span className="block truncate text-sm text-text">{table.section}</span>}
                    {table.capacity > 0 && (
                      <span aria-hidden="true" className="mt-1.5 flex flex-wrap gap-1">
                        {Array.from({ length: Math.min(table.capacity, 8) }, (_, i) => (
                          <span key={i} className="size-2 rounded-full bg-text-3" />
                        ))}
                      </span>
                    )}
                  </span>
                  <span className={cx('mt-auto inline-flex items-center gap-2 text-base font-bold', label)}>
                    <Icon aria-hidden="true" className="size-4" />
                    {t(`waiter.tables.state.${state}`)}
                  </span>
                  {session && (
                    <span className="inline-flex items-center gap-1 text-sm text-text">
                      <ShoppingBag aria-hidden="true" className="size-4" />
                      {t('waiter.tables.orders', { count: session.orderCount })}
                    </span>
                  )}
                  {session?.openedAt && (
                    <span className="text-sm text-text-2 tabular-nums">
                      {(() => {
                        const minutes = Math.floor(elapsedSeconds(session.openedAt, now) / 60);
                        return minutes >= 60 ? t('waiter.tables.ageHours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 }) : t('waiter.tables.age', { minutes });
                      })()}
                    </span>
                  )}
                </m.button>
              </StaggerItem>
            );
          })}
        </Stagger>
      )}

      {selected && <TableSheet row={selected} onClose={() => setOpenId(null)} />}
    </section>
  );
}

function TableSheet({ row, onClose }) {
  const { t } = useTranslation();
  const { table, session, state } = row;
  const { Icon, pill } = STATES[state];
  const detail = useSession(session?.id);
  const { serve, servingId } = useServeAction();
  const orders = detail.data?.bill.orders ?? [];

  return (
    <Sheet
      open
      exit
      onClose={onClose}
      title={tableTitle(t, 'waiter.order.table', table.label)}
      footer={
        <Link to={`/staff/waiter/new?table=${encodeURIComponent(table.id)}`} className={buttonClass({ variant: 'secondary', size: 'lg', className: 'w-full sm:w-auto' })}>
          <Plus aria-hidden="true" className="size-5" />
          {t('waiter.tables.newOrder')}
        </Link>
      }
    >
      <p className={cx('mb-4 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium', pill)}>
        <Icon aria-hidden="true" className="size-4" />
        {t(`waiter.tables.state.${state}`)}
      </p>
      {state === 'unknown' ? null : !session ? (
        <EmptyState icon={Armchair} illustration={<Illustration name="table" />} title={t('waiter.tables.noOrders')} className="py-6" />
      ) : detail.isPending ? (
        <SheetSkeleton />
      ) : detail.isError ? (
        <Banner tone="danger">{errorMessage(t, detail.error)}</Banner>
      ) : orders.length === 0 ? (
        <EmptyState icon={Armchair} illustration={<Illustration name="table" />} title={t('waiter.tables.noOrders')} className="py-6" />
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id} className="surface-card p-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <Link to={`/staff/waiter/orders/${o.id}`} className="inline-flex min-h-12 items-center gap-1 rounded-lg type-subheading text-primary underline">
                  {t('waiter.order.no', { no: o.orderNo })}
                  <ChevronRight aria-hidden="true" className="size-4" />
                </Link>
                <StatusChip status={o.status} />
                <span className="ml-auto inline-flex items-center gap-2 text-text-2">
                  <ShoppingBag aria-hidden="true" className="size-4" />
                  {t('waiter.order.items', { count: itemCount(o) })}
                </span>
                <Money paisa={o.total} className="text-lg font-bold" />
              </div>
              {o.status === 'ready' && (
                <Button size="lg" className="mt-2 w-full" loading={servingId === o.id} onClick={() => serve(o)}>
                  {t('waiter.actions.serve')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/** Two order rows: number + status chip, then item count and total. */
function SheetSkeleton() {
  return (
    <LoadingStatus className="space-y-3">
      {[0, 1].map((i) => (
        <div key={i} aria-hidden="true" className="surface-card flex flex-wrap items-center gap-3 p-3">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-7 w-24 rounded-full" />
          <Skeleton className="ml-auto h-6 w-24" />
        </div>
      ))}
    </LoadingStatus>
  );
}
