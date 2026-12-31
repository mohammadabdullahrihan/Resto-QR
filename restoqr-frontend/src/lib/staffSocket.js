import { useEffect } from 'react';
import { useAuthStore } from '../stores/authStore.js';
import { useSocketStore } from '../stores/socketStore.js';
import { connectSocket, disconnectSocket, getSocket } from './socket.js';
import { refreshSession } from './api.js';
import { queryClient } from './queryClient.js';
import { logout } from './auth.js';
import { EVENTS } from './events.js';
import { realtimeOff } from './livePoll.js';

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
    if (realtimeOff()) {
      // No socket server on this host: the lists poll (lib/livePoll.js). Coming back online refetches at once.
      const refetch = () => queryClient.invalidateQueries();
      setStatus('polling');
      window.addEventListener('online', refetch);
      return () => {
        window.removeEventListener('online', refetch);
        setStatus('idle');
      };
    }
    const socket = getSocket();
    let refreshedOnce = false;

    const onConnect = () => {
      refreshedOnce = false;
      setStatus('live');
      queryClient.invalidateQueries(); // backfill
    };
    const onDisconnect = async (reason) => {
      setStatus('down');
      // The server ends every staff socket when its access token expires (~15 min). socket.io does not reconnect
      // after a server-initiated disconnect, so refresh the token and connect again ourselves.
      if (reason !== 'io server disconnect') return;
      try {
        await refreshSession();
        socket.connect();
      } catch (err) {
        if (err?.code !== 'NETWORK') useAuthStore.getState().clear(); // the session is really gone
      }
    };
    // A refresh that failed for lack of network leaves the socket parked (socket.io does not retry a server-side
    // disconnect or a rejected handshake): try again as soon as the browser says the network is back.
    const onOnline = () => {
      if (!socket.connected && !socket.active) socket.connect();
    };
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
      } catch (err) {
        // A refresh the server refused means the session is over; a network failure retries when the network is back
        // (`onOnline`), and the next UNAUTHORIZED may then refresh again instead of counting as a second failure.
        if (err?.code !== 'NETWORK') useAuthStore.getState().clear();
        else refreshedOnce = false;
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
    window.addEventListener('online', onOnline);
    setStatus('connecting');
    connectSocket();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onError);
      window.removeEventListener('online', onOnline);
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
