import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { publicApi } from '../../lib/api.js';
import { isNetworkError, errorCode } from '../../lib/errors.js';
import { useCustomer } from './context.js';
import { clearMenuCache, clearSessionToken, getSessionToken, readMenuCache, setSessionToken, writeMenuCache } from './session.js';

// Query keys start with the area ('menu', 'orders') as the conventions ask. The customer calls only the
// public endpoints (docs/api.md): the entry, /public/orders and /public/calls, all under the table token.

const TERMINAL = new Set(['rejected', 'cancelled', 'paid']);

/**
 * QR entry: the restaurant, the table and the menu, plus a table session token that is kept in
 * sessionStorage. When the phone is offline the last good copy of the menu (localStorage) is returned
 * with `fromCache: true`, so the menu still opens and the screen can say that ordering is off.
 */
export function useEntry(slug, qrToken) {
  return useQuery({
    queryKey: ['menu', 'public', slug, qrToken],
    staleTime: 60_000,
    refetchOnReconnect: 'always',
    // While showing the cached copy, keep trying to get back online.
    refetchInterval: (query) => (query.state.data?.fromCache ? 15_000 : false),
    queryFn: async () => {
      try {
        const data = await publicApi(`/public/r/${encodeURIComponent(slug)}/t/${encodeURIComponent(qrToken)}`, { token: getSessionToken(slug, qrToken) ?? undefined });
        const { sessionToken, ...entry } = data;
        // null = "the session you sent is still valid": keep using it.
        if (sessionToken) setSessionToken(slug, qrToken, sessionToken);
        writeMenuCache(slug, qrToken, entry);
        return { ...entry, fromCache: false };
      } catch (err) {
        if (isNetworkError(err)) {
          const cached = readMenuCache(slug, qrToken);
          if (cached) return { ...cached, fromCache: true };
        }
        // A QR that no longer works must not keep serving a stale menu or a dead session.
        if (['NOT_FOUND', 'ACCOUNT_SUSPENDED'].includes(errorCode(err))) {
          clearSessionToken(slug, qrToken);
          clearMenuCache(slug, qrToken);
        }
        throw err;
      }
    },
  });
}

/** `request(path, options)` for the public endpoints that need the table token; a dead token ends the session (C-ERR). */
export function useTableRequest() {
  const { slug, qrToken, expire } = useCustomer();
  return async (path, options = {}) => {
    const token = getSessionToken(slug, qrToken);
    if (!token) {
      expire();
      throw Object.assign(new Error('no table session'), { code: 'TABLE_TOKEN_INVALID', status: 401 });
    }
    try {
      return await publicApi(path, { ...options, token });
    } catch (err) {
      if (errorCode(err) === 'TABLE_TOKEN_INVALID') expire();
      throw err;
    }
  };
}

export function usePlaceOrder() {
  const request = useTableRequest();
  return useMutation({ mutationFn: (body) => request('/public/orders', { method: 'POST', body }).then((r) => r.order) });
}

/** One order of this table. Polls every 10 s unless a live socket is delivering updates (`live`) or the order is finished. */
export function useOrder(orderId, { live = false } = {}) {
  const request = useTableRequest();
  return useQuery({
    queryKey: ['orders', 'public', orderId],
    queryFn: () => request(`/public/orders/${encodeURIComponent(orderId)}`).then((r) => r.order),
    refetchInterval: (query) => (live || TERMINAL.has(query.state.data?.status) ? false : 10_000),
  });
}

/** The last order this phone placed, for the "your order" link on the menu (no request when there is none). */
export function useLastOrder(orderId) {
  const request = useTableRequest();
  return useQuery({
    queryKey: ['orders', 'public', orderId],
    queryFn: () => request(`/public/orders/${encodeURIComponent(orderId)}`).then((r) => r.order),
    enabled: Boolean(orderId),
    staleTime: 10_000,
    retry: false,
  });
}

export function useCancelOrder(orderId) {
  const request = useTableRequest();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => request(`/public/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST' }).then((r) => r.order),
    onSuccess: (order) => qc.setQueryData(['orders', 'public', orderId], order),
    // ORDER_STATE_INVALID: the waiter acted first. Show what really happened.
    onError: () => qc.invalidateQueries({ queryKey: ['orders', 'public', orderId] }),
  });
}

/** POST /public/calls. A 429 carries `details.retryAfterSeconds`: the 60 s cooldown of that (table, type). */
export function usePlaceCall() {
  const request = useTableRequest();
  return useMutation({ mutationFn: (type) => request('/public/calls', { method: 'POST', body: { type } }) });
}
