import { useCallback, useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast, cx } from '../../components/ui/index.js';
import { EVENTS } from '../../lib/events.js';
import { useSocketEvent } from '../../lib/staffSocket.js';
import { useSoundStore, vibrate } from '../../lib/waiterSound.js';
import { registerWaiterSenders } from '../../lib/waiterSenders.js';
import { useOrders } from './api.js';
import QueuePanel from './QueuePanel.jsx';
import SoundToggle from './SoundToggle.jsx';

const LINKS = [
  { to: '/staff/waiter', key: 'inbox', end: true },
  { to: '/staff/waiter/tables', key: 'tables' },
  { to: '/staff/waiter/new', key: 'newOrder' },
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
  const soundOn = useSoundStore((s) => s.enabled);
  // Same query as the inbox's "new" tab, so it costs nothing extra; the count rides on the Inbox link on every waiter screen.
  const placedCount = useOrders(['placed']).data?.length ?? 0;

  useEffect(() => {
    registerWaiterSenders(); // how queued 'order' and 'status' rows reach the server
  }, []);

  // The sound was remembered but this page load has not had a gesture yet: the first tap or key unlocks it.
  useEffect(() => {
    if (!soundOn) return undefined;
    const unlock = () => useSoundStore.getState().unlockOnGesture();
    const opts = { once: true, capture: true };
    document.addEventListener('pointerdown', unlock, opts);
    document.addEventListener('keydown', unlock, opts);
    return () => {
      document.removeEventListener('pointerdown', unlock, { capture: true });
      document.removeEventListener('keydown', unlock, { capture: true });
    };
  }, [soundOn]);

  const onNewOrder = useCallback(
    (p) => {
      useSoundStore.getState().notify();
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

  return (
    <div className="mx-auto w-full max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label={t('waiter.nav.label')} className="flex flex-wrap gap-1">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                cx('inline-flex min-h-12 items-center rounded-md px-4 text-base font-medium', isActive ? 'bg-surface-2 text-text' : 'text-text-2 hover:bg-surface-2')
              }
            >
              {t(`waiter.nav.${l.key}`)}
              {l.key === 'inbox' && placedCount > 0 && (
                <span className="ml-2 rounded-full bg-primary px-2 text-caption text-primary-text" data-testid="inbox-badge">
                  {placedCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto">
          <SoundToggle />
        </div>
        <p role="status" className="sr-only">
          {placedCount > 0 ? t('waiter.alerts.newCount', { count: placedCount }) : ''}
        </p>
      </div>
      <QueuePanel />
      <Outlet />
    </div>
  );
}
