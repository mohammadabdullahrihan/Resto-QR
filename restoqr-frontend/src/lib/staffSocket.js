import { useEffect } from 'react';
import { useAuthStore } from '../stores/authStore.js';
import { useSocketStore } from '../stores/socketStore.js';
import { connectSocket, disconnectSocket, getSocket } from './socket.js';
import { refreshSession } from './api.js';
import { queryClient } from './queryClient.js';
import { logout } from './auth.js';
import { EVENTS } from './events.js';

// Which cached lists a realtime event makes stale. Realtime only ever says "something changed":
// the data itself always comes from the API, so the server stays the single source of truth.
const INVALIDATES = {
  [EVENTS.ORDER_NEW]: ['orders', 'sessions', 'kitchen'],
  [EVENTS.ORDER_CONFIRMED]: ['orders', 'sessions', 'kitchen'],
  [EVENTS.ORDER_REJECTED]: ['orders'],
  [EVENTS.ORDER_STATUS]: ['orders', 'sessions', 'kitchen'],
  [EVENTS.CALL_NEW]: ['calls'],
  [EVENTS.CALL_HANDLED]: ['calls'],
  [EVENTS.MENU_UPDATED]: ['menu'],
  [EVENTS.SETTINGS_UPDATED]: ['restaurant'],
};

/**
 * The staff realtime connection (docs/02 §2.3). Mount it once, in the staff layout.
 *  - connects with the CURRENT access token on every (re)connect;
 *  - on connect_error UNAUTHORIZED: refresh the session once and reconnect, else sign out;
 *  - on every (re)connect: invalidate every cached list, which is the backfill for anything
 *    missed while the socket was down (the lists re-fetch with `?since=` where they support it).
 */
export function useStaffSocket() {
  const signedIn = useAuthStore((s) => s.status === 'authenticated');
  const limited = useAuthStore((s) => s.limited);

  useEffect(() => {
    if (!signedIn || limited) return undefined;
    const { setStatus } = useSocketStore.getState();
    const socket = getSocket();
    let refreshedOnce = false;

    const onConnect = () => {
      refreshedOnce = false;
      setStatus('live');
      queryClient.invalidateQueries(); // backfill
    };
    const onDisconnect = () => setStatus('down');
    const onError = async (err) => {
      setStatus('down');
      if (err?.message !== 'UNAUTHORIZED' || refreshedOnce) {
        if (err?.message === 'UNAUTHORIZED') await logout();
        return;
      }
      refreshedOnce = true;
      try {
        await refreshSession();
        socket.connect();
      } catch {
        // refreshSession's failure path already signs the user out (api.js); a network failure just retries below.
      }
    };
    const handlers = Object.entries(INVALIDATES).map(([event, keys]) => {
      const fn = () => keys.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
      socket.on(event, fn);
      return [event, fn];
    });

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onError);
    setStatus('connecting');
    connectSocket();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onError);
      handlers.forEach(([event, fn]) => socket.off(event, fn));
      disconnectSocket();
      setStatus('idle');
    };
  }, [signedIn, limited]);
}

/** Run `handler(payload)` when a socket event arrives (sound on a new order, a toast, …). */
export function useSocketEvent(event, handler) {
  useEffect(() => {
    const socket = getSocket();
    socket.on(event, handler);
    return () => socket.off(event, handler);
  }, [event, handler]);
}
