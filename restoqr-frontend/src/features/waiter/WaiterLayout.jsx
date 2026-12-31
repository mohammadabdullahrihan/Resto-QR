import { useCallback, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Inbox, LayoutGrid, SquarePlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import StaffSoundToggle from '../../components/StaffSoundToggle.jsx';
import { toast, cx } from '../../components/ui/index.js';
import { EVENTS } from '../../lib/events.js';
import { useNewItems, usePolling } from '../../lib/livePoll.js';
import { useSocketEvent } from '../../lib/staffSocket.js';
import { useStaffSound, vibrate } from '../../lib/staffSound.js';
import { registerWaiterSenders } from '../../lib/waiterSenders.js';
import { useCalls, useOrders, useTableLabels } from './api.js';
import QueuePanel from './QueuePanel.jsx';
import { m, PageTransition, SPRING } from '../../components/motion/index.js';

// Inbox, tables and manual order are separate screens under /staff/waiter: each fades in when you switch to it.
const waiterScreen = (pathname) => pathname.split('/').slice(0, 4).join('/');

const LINKS = [
  { to: '/staff/waiter', key: 'inbox', end: true, Icon: Inbox },
  { to: '/staff/waiter/tables', key: 'tables', Icon: LayoutGrid },
  { to: '/staff/waiter/new', key: 'newOrder', Icon: SquarePlus },
];

// A new-order toast must not vanish while the waiter is busy elsewhere: it stays until dismissed. (The toast store
// has no "forever"; the largest delay setTimeout accepts is ~24 days, longer than any shift.)
const UNTIL_DISMISSED = 2 ** 31 - 1;

/**
 * Shell of the waiter app (/staff/waiter/*): section links, the sound control, the offline-queue panel and the
 * alerts for new orders and calls (they must work on every waiter screen, not only the inbox).
 */
export default function WaiterLayout() {
  const { t } = useTranslation();
  // Same query as the inbox's "new" tab, so it costs nothing extra; the count rides on the Inbox link on every waiter screen.
  const placed = useOrders(['placed']).data;
  const placedCount = placed?.length ?? 0;
  const calls = useCalls('open').data; // same query as the inbox's calls tab
  const labels = useTableLabels();
  const polling = usePolling();

  useEffect(() => {
    registerWaiterSenders(); // how queued 'order' and 'status' rows reach the server
  }, []);

  const onNewOrder = useCallback(
    (p) => {
      useStaffSound.getState().notify('waiter');
      vibrate();
      toast.info(t('waiter.alerts.newOrder', { table: p?.tableLabel ?? '—' }), { duration: UNTIL_DISMISSED });
    },
    [t],
  );
  const onNewCall = useCallback(
    (p) => {
      vibrate();
      toast.info(t(p?.type === 'bill' ? 'waiter.alerts.billCall' : 'waiter.alerts.waiterCall', { table: p?.tableLabel ?? '—' }));
    },
    [t],
  );
  useSocketEvent(EVENTS.ORDER_NEW, onNewOrder);
  useSocketEvent(EVENTS.CALL_NEW, onNewCall);
  // With no socket (06 D104) the polled lists are the only news: the same alert for an order or call that just appeared.
  useNewItems(placed, { active: polling, onNew: (o) => onNewOrder({ tableLabel: labels.get(o.tableId) }) });
  useNewItems(calls, { active: polling, onNew: (c) => onNewCall({ type: c.type, tableLabel: c.tableLabel }) });

  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="mb-4 flex flex-wrap items-start gap-x-3 gap-y-2">
        <nav aria-label={t('waiter.nav.label')} className="flex w-full min-w-0 gap-1 rounded-2xl border-2 border-bezel-edge bg-bezel p-1 elevate-soft sm:w-auto">
          {LINKS.map(({ to, key, end, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cx(
                  'relative isolate inline-flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0 rounded-xl px-2 text-sm font-medium transition-ui sm:min-h-12 sm:flex-none sm:flex-row sm:gap-2 sm:px-4 sm:text-base',
                  isActive ? 'font-bold text-text' : 'text-text-2 hover:bg-surface hover:text-text',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <m.span layoutId="waiter-nav-pill" transition={SPRING} className="absolute inset-0 -z-10 rounded-xl bg-surface elevate-soft" />}
                  <Icon aria-hidden="true" className="size-5 shrink-0" />
                  <span className="flex items-center gap-1 whitespace-nowrap">
                {t(`waiter.nav.${key}`)}
                {key === 'inbox' && placedCount > 0 && (
                  <span className="rounded-full bg-primary px-2 text-caption text-primary-text" data-testid="inbox-badge">
                    {placedCount}
                  </span>
                )}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto">
          <StaffSoundToggle role="waiter" />
        </div>
        <p role="status" className="sr-only">
          {placedCount > 0 ? t('waiter.alerts.newCount', { count: placedCount }) : ''}
        </p>
      </div>
      <QueuePanel />
      <PageTransition routeKey={waiterScreen}>
        <Outlet />
      </PageTransition>
    </div>
  );
}
