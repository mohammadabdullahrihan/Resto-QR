import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { isNetworkError } from '../../lib/errors.js';
import { db } from '../../lib/offlineDb.js';
import { enqueue } from '../../lib/syncQueue.js';
import { useSocketStore } from '../../stores/socketStore.js';

// Server state for the waiter app. Query keys start with the area so realtime invalidates them
// (lib/staffSocket.js): ['orders', …], ['calls', …], ['sessions', …], ['menu', …], ['tables', …], ['restaurant', …].

export const ACTIVE_STATUSES = ['confirmed', 'preparing', 'ready'];

// While the live socket is down the lists poll, so a waiter still sees new orders (the strip tells them why).
const useFallbackPoll = () => useSocketStore((s) => s.status === 'down');

// Live lists run from the cache when there is one and fail fast when there is not (a cold start with no connection
// must show "no internet", not a skeleton that never ends): while the device is offline a failure is not retried, and
// the list refetches when the connection returns. Screens read `fetchStatus === 'paused'` / a NETWORK error to show the
// banner (QueryBoundary).
const offlineFirst = () => ({ networkMode: 'offlineFirst', ...(navigator.onLine ? {} : { retry: false }) });

// ---- orders -------------------------------------------------------------------------------------

/** Orders in the given statuses, oldest first (the server sorts work queues that way). */
export function useOrders(statuses, { enabled = true } = {}) {
  const status = statuses.join(',');
  const poll = useFallbackPoll();
  return useQuery({
    ...offlineFirst(),
    queryKey: ['orders', 'list', status],
    enabled,
    refetchInterval: poll ? 15_000 : false,
    queryFn: ({ signal }) => api(`/orders?status=${status}&limit=200`, { signal }).then((d) => d.items),
  });
}

export function useOrder(id) {
  return useQuery({
    ...offlineFirst(),
    queryKey: ['orders', 'detail', id],
    queryFn: ({ signal }) => api(`/orders/${id}`, { signal }).then((d) => d.order),
  });
}

const refresh = (qc) => Promise.all([qc.invalidateQueries({ queryKey: ['orders'] }), qc.invalidateQueries({ queryKey: ['sessions'] })]);

/** placed → confirmed. `items` only when the waiter edited the lines. Needs the server: no offline queue. */
export function useConfirmOrder() {
  const qc = useQueryClient();
  return useMutation({
    networkMode: 'always', // offline must fail fast with NETWORK, not wait forever
    mutationFn: ({ id, items }) => api(`/orders/${id}/confirm`, { method: 'PATCH', body: items ? { items } : {} }).then((d) => d.order),
    onSettled: () => refresh(qc),
  });
}

export function useRejectOrder() {
  const qc = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: ({ id, reasonCode, note }) => api(`/orders/${id}/reject`, { method: 'PATCH', body: { reasonCode, ...(note && { note }) } }).then((d) => d.order),
    onSettled: () => refresh(qc),
  });
}

/**
 * ready → served. Optimistic, and allowed offline (02 §5): without a connection the change goes to the outbox.
 * If the server later answers ORDER_STATE_INVALID the outbox row is parked and the badge says so.
 */
export function useServeOrder() {
  const qc = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({ order, tableLabel }) => {
      const queue = async () => {
        await enqueue('status', { orderId: order.id, status: 'served', meta: { orderNo: order.orderNo, tableLabel } });
        return { queued: true };
      };
      if (!navigator.onLine) return queue();
      try {
        await api(`/orders/${order.id}/status`, { method: 'PATCH', body: { status: 'served' } });
        return { queued: false };
      } catch (e) {
        if (isNetworkError(e)) return queue();
        throw e;
      }
    },
    onMutate: async ({ order }) => {
      await qc.cancelQueries({ queryKey: ['orders'] });
      const snapshot = qc.getQueriesData({ queryKey: ['orders'] });
      for (const [key, data] of snapshot) {
        if (!data) continue;
        if (key[1] === 'list') qc.setQueryData(key, data.filter((o) => o.id !== order.id)); // 'served' is in none of the work lists
        else if (key[1] === 'detail' && data.id === order.id) qc.setQueryData(key, { ...data, status: 'served' });
      }
      return { snapshot };
    },
    onError: (_e, _v, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => refresh(qc),
  });
}

// ---- reference data (cached in IndexedDB so a waiter can take an order with no connection) --------

/** Fetch, remember in Dexie `menuCache`, and on a network failure fall back to the last copy. */
async function cachedFetch(key, fetcher) {
  try {
    const value = await fetcher();
    db.menuCache.put({ key, data: value, savedAt: Date.now() }).catch(() => {});
    return { ...value, fromCache: false };
  } catch (e) {
    if (isNetworkError(e)) {
      const row = await db.menuCache.get(key).catch(() => null);
      if (row) return { ...row.data, fromCache: true, savedAt: row.savedAt };
    }
    throw e;
  }
}

const cachedQuery = {
  networkMode: 'always', // run offline too: the queryFn then reads the cached copy
  retry: (count, err) => !isNetworkError(err) && !(err?.status >= 400 && err?.status < 500) && count < 2,
};

/** { categories, items, fromCache }. Items include hidden ones (existing order lines may point at them). */
export function useStaffMenu() {
  return useQuery({
    ...cachedQuery,
    queryKey: ['menu', 'staff'],
    queryFn: () =>
      cachedFetch('staff', async () => {
        const [categories, items] = await Promise.all([api('/menu/categories'), api('/menu/items')]);
        return { categories: categories.items, items: items.items };
      }),
  });
}

/** { items: Table[], fromCache } */
export function useTables() {
  return useQuery({
    ...cachedQuery,
    queryKey: ['tables', 'list'],
    queryFn: () => cachedFetch('staff:tables', async () => ({ items: (await api('/tables?active=true')).items })),
  });
}

/** { restaurant, fromCache }: VAT and service percentages for the estimate shown before the server answers. */
export function useFloorRestaurant() {
  return useQuery({
    ...cachedQuery,
    queryKey: ['restaurant', 'floor'],
    queryFn: () => cachedFetch('staff:restaurant', async () => ({ restaurant: (await api('/restaurant')).restaurant })),
  });
}

/** id → label, so order cards can say "টেবিল 5". */
export function useTableLabels() {
  const { data } = useTables();
  return useMemo(() => new Map((data?.items ?? []).map((t) => [t.id, t.label])), [data]);
}

// ---- calls & sessions -----------------------------------------------------------------------------

export function useCalls(status = 'open') {
  const poll = useFallbackPoll();
  return useQuery({
    ...offlineFirst(),
    queryKey: ['calls', 'list', status],
    refetchInterval: poll ? 15_000 : false,
    queryFn: ({ signal }) => api(`/calls?status=${status}`, { signal }).then((d) => d.items),
  });
}

/** Acknowledge a call. Idempotent on the server, so a second waiter tapping at once is fine. */
export function useHandleCall() {
  const qc = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: (id) => api(`/calls/${id}/handle`, { method: 'PATCH' }).then((d) => d.call),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: ['calls'] });
      const snapshot = qc.getQueriesData({ queryKey: ['calls'] });
      for (const [key, data] of snapshot) if (Array.isArray(data)) qc.setQueryData(key, data.filter((c) => c.id !== id));
      return { snapshot };
    },
    onError: (_e, _id, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['calls'] }),
  });
}

/** Open and billing table sessions (waiters may read them). */
export function useSessions() {
  const poll = useFallbackPoll();
  return useQuery({
    ...offlineFirst(),
    queryKey: ['sessions', 'list'],
    refetchInterval: poll ? 15_000 : false,
    queryFn: ({ signal }) => api('/sessions', { signal }).then((d) => d.items),
  });
}

/** One session with all its orders (the bill view lists every order, flagged billable or not). */
export function useSession(id) {
  return useQuery({
    ...offlineFirst(),
    queryKey: ['sessions', 'detail', id],
    enabled: !!id,
    queryFn: ({ signal }) => api(`/sessions/${id}`, { signal }),
  });
}
