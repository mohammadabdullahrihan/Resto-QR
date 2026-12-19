import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Armchair, Bell, CircleHelp, Receipt, Utensils } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, cx, EmptyState, Money, Sheet, SkeletonList, StatusChip } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';
import { useNow } from '../../lib/useNow.js';
import { useCalls, useSession, useSessions, useTables } from './api.js';
import CallList from './CallList.jsx';
import { isOffline } from './isOffline.js';
import OfflineNotice from './OfflineNotice.jsx';
import { itemCount } from './orderUtils.js';
import { useServeAction } from './useServe.js';

// Priority: a bill request outranks a call, which outranks "has an open session", which outranks free.
// `unknown` is for when the sessions could not be loaded: a table is never shown as free on a guess.
// Every state has its own icon and words; the tint is only a hint (03 §1.4).
const STATES = {
  bill: { Icon: Receipt, tile: 'border-info bg-info-bg', label: 'text-info' },
  call: { Icon: Bell, tile: 'border-warning bg-warning-bg', label: 'text-warning' },
  occupied: { Icon: Utensils, tile: 'border-success bg-success-bg', label: 'text-success' },
  free: { Icon: Armchair, tile: 'border-border-strong bg-surface', label: 'text-text-2' },
  unknown: { Icon: CircleHelp, tile: 'border-dashed border-border-strong bg-surface', label: 'text-text-2' },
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

  return (
    <section>
      <h1 className="mb-4 text-2xl font-bold">{t('waiter.tables.title')}</h1>

      {(calls.data?.length ?? 0) > 0 && (
        <div className="mb-6">
          <h2 className="mb-2 text-xl font-bold">{t('waiter.calls.title')}</h2>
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

      <ul className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-2" aria-label={t('waiter.tables.legend')}>
        {Object.entries(STATES)
          .filter(([key]) => key !== 'unknown' || !sessionsKnown)
          .map(([key, { Icon }]) => (
            <li key={key} className="inline-flex items-center gap-1">
              <Icon aria-hidden="true" className="size-4" />
              {t(`waiter.tables.state.${key}`)}
            </li>
          ))}
      </ul>

      {tables.isPending || sessions.isPending ? (
        <SkeletonList rows={3} rowClassName="h-20" />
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
        <EmptyState icon={Armchair} title={t('waiter.manual.noTables')} />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rows.map(({ table, session, state }) => {
            const { Icon, tile, label } = STATES[state];
            return (
              <li key={table.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(table.id)}
                  className={cx('flex min-h-24 w-full flex-col items-start gap-1 rounded-lg border-2 p-3 text-left', tile)}
                >
                  <span className="text-xl font-bold text-text">{table.label}</span>
                  {table.section && <span className="text-sm text-text-2">{table.section}</span>}
                  <span className={cx('inline-flex items-center gap-1 text-sm font-medium', label)}>
                    <Icon aria-hidden="true" className="size-4" />
                    {t(`waiter.tables.state.${state}`)}
                  </span>
                  {session && <span className="text-sm text-text-2">{t('waiter.tables.orders', { count: session.orderCount })}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selected && <TableSheet row={selected} onClose={() => setOpenId(null)} />}
    </section>
  );
}

function TableSheet({ row, onClose }) {
  const { t } = useTranslation();
  const { table, session, state } = row;
  const detail = useSession(session?.id);
  const { serve, servingId } = useServeAction();
  const orders = detail.data?.bill.orders ?? [];

  return (
    <Sheet open onClose={onClose} title={t('waiter.order.table', { label: table.label })}>
      <p className="mb-3 text-text-2">{t(`waiter.tables.state.${state}`)}</p>
      {state === 'unknown' ? null : !session ? (
        <EmptyState title={t('waiter.tables.noOrders')} />
      ) : detail.isPending ? (
        <SkeletonList rows={2} rowClassName="h-16" />
      ) : detail.isError ? (
        <Banner tone="danger">{errorMessage(t, detail.error)}</Banner>
      ) : orders.length === 0 ? (
        <EmptyState title={t('waiter.tables.noOrders')} />
      ) : (
        <ul className="space-y-2">
          {orders.map((o) => (
            <li key={o.id} className="rounded-lg border border-border bg-surface p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/staff/waiter/orders/${o.id}`} className="inline-flex min-h-12 items-center text-lg font-medium text-primary underline">
                  {t('waiter.order.no', { no: o.orderNo })}
                </Link>
                <StatusChip status={o.status} />
                <span className="ml-auto text-text-2">{t('waiter.order.items', { count: itemCount(o) })}</span>
                <Money paisa={o.total} className="font-medium" />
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
