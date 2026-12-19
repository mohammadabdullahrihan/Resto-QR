import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { create } from 'zustand';
import { api } from '../../lib/api.js';
import { errorCode } from '../../lib/errors.js';
import { queryClient } from '../../lib/queryClient.js';
import { enqueue, registerSenders } from '../../lib/syncQueue.js';
import { useSocketStore } from '../../stores/socketStore.js';

// The kitchen sees only orders a waiter has confirmed: the server enforces it (GET /kitchen/orders returns
// confirmed|preparing|ready), and the filter below is a second belt for a stale cache.
export const COOKING = ['confirmed', 'preparing', 'ready'];
export const NEXT = { confirmed: 'preparing', preparing: 'ready' };
const RANK = { confirmed: 0, preparing: 1, ready: 2 };
const KEY = ['kitchen', 'orders'];
const POLL_WHEN_SOCKET_DOWN_MS = 15_000;

/** The board. Falls back to polling while the live connection is down. */
export function useKitchenOrders() {
  const socketDown = useSocketStore((s) => s.status === 'down');
  return useQuery({
    // Run from the cache when there is one, fail fast when there is not: a cold start with no connection shows
    // "no internet" instead of a skeleton that never ends (offline = no retries; it refetches on reconnect).
    networkMode: 'offlineFirst',
    ...(navigator.onLine ? {} : { retry: false }),
    queryKey: KEY,
    queryFn: () => api('/kitchen/orders?limit=200').then((r) => r.items.filter((o) => COOKING.includes(o.status))),
    refetchInterval: socketDown ? POLL_WHEN_SOCKET_DOWN_MS : false,
  });
}

// What the cook just did but the server has not confirmed yet (also: queued while offline).
// The server's status wins as soon as it has caught up (or passed it).
const useMoves = create((set) => ({
  moves: {},
  put: (id, status) => set((s) => ({ moves: { ...s.moves, [id]: status } })),
  drop: (id) =>
    set((s) => {
      const { [id]: _gone, ...rest } = s.moves;
      return { moves: rest };
    }),
}));

/** Orders with the not-yet-confirmed moves applied. */
export function useWithMoves(orders) {
  const moves = useMoves((s) => s.moves);
  return orders?.map((o) => (moves[o.id] && RANK[moves[o.id]] > RANK[o.status] ? { ...o, status: moves[o.id], pending: true } : o));
}

const patchCache = (qc, id, patch) => qc.setQueryData(KEY, (old) => old?.map((o) => (o.id === id ? { ...o, ...patch } : o)));
const pick = (order) => ({
  status: order.status,
  ...(order.preparingAt !== undefined && { preparingAt: order.preparingAt }),
  ...(order.readyAt !== undefined && { readyAt: order.readyAt }),
});

const putStatus = (id, status) => api(`/orders/${id}/status`, { method: 'PATCH', body: { status } });

// Replaying a queued move: a 4xx means the server moved on without us (someone else advanced or cancelled
// the order). The server wins, so the move is dropped instead of retried forever.
registerSenders({
  kitchenStatus: async ({ id, status }) => {
    try {
      await putStatus(id, status);
    } catch (err) {
      // Only "the server moved on" answers drop the move; auth, timeout and rate-limit answers must be retried.
      if (![400, 404, 409].includes(err?.status)) throw err;
    }
    useMoves.getState().drop(id);
    queryClient.invalidateQueries({ queryKey: ['kitchen'] });
  },
});

/**
 * Advance one ticket (confirmed → preparing → ready). Instant on screen; if the device is offline the move
 * is queued in the outbox (docs/02 §5 "queue allowed"). Resolves to 'sent' | 'queued' | 'failed'.
 * The server has no reverse transition, so there is no undo (see the report: SPEC GAP).
 */
export async function advanceOrder(qc, order) {
  const to = NEXT[order.status];
  if (!to) return 'failed';
  const queue = async () => {
    await enqueue('kitchenStatus', { id: order.id, status: to });
    return 'queued';
  };
  useMoves.getState().put(order.id, to);
  if (!navigator.onLine) return queue();
  try {
    const { order: updated } = await putStatus(order.id, to);
    patchCache(qc, order.id, pick(updated));
    useMoves.getState().drop(order.id);
    qc.invalidateQueries({ queryKey: ['kitchen'] });
    return 'sent';
  } catch (err) {
    if (errorCode(err) === 'NETWORK') return queue();
    useMoves.getState().drop(order.id);
    qc.invalidateQueries({ queryKey: ['kitchen'] });
    throw err;
  }
}

/** Tick one line as ready (needs the server). The order follows its lines on the server. */
export async function markItemReady(qc, orderId, itemId) {
  const { order } = await api(`/kitchen/orders/${orderId}/items/${itemId}`, { method: 'PATCH', body: { status: 'ready' } });
  patchCache(qc, orderId, { ...pick(order), ...(order.items && { items: order.items }) });
  qc.invalidateQueries({ queryKey: ['kitchen'] });
}

/** Keeps the screen on while the board is open (feature-detected; re-acquired when the tab is shown again). */
export function useWakeLock() {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!('wakeLock' in navigator)) return undefined;
    let lock = null;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || lock) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (cancelled) return next.release?.().catch(() => {});
        lock = next;
        setActive(true);
        next.addEventListener?.('release', () => {
          if (lock === next) lock = null;
          if (!cancelled) setActive(false);
        });
      } catch {
        setActive(false); // denied (battery saver, no user gesture yet): the board still works
      }
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', acquire);
      lock?.release?.().catch(() => {});
    };
  }, []);
  return active;
}
