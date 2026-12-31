import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';
import { useLivePollMs } from '../../lib/livePoll.js';

// Billing needs the server: nothing here is queued offline (docs/02 §5).
// Reads run from the cache when there is one and fail fast when there is not (a cold start with no connection shows
// "no internet", not a skeleton that never ends): while the device is offline a failure is not retried, and the read
// is repeated when the connection returns.
const offlineFirst = () => ({ networkMode: 'offlineFirst', ...(navigator.onLine ? {} : { retry: false }) });

/** Open and billing tables, oldest first (X1). */
export const useSessions = () => useQuery({ ...offlineFirst(), queryKey: ['sessions', 'list'], refetchInterval: useLivePollMs(), queryFn: () => api('/sessions?limit=200').then((r) => r.items) });

/** One session with its bill. The bill is recomputed by the server on every read, so refetching is always safe. */
export const useSessionBill = (id) => useQuery({ ...offlineFirst(), queryKey: ['sessions', 'bill', id], queryFn: () => api(`/sessions/${id}`) });

/** "Open the bill": the session moves to `billing` and the totals are recomputed. Repeating it is harmless. */
export const startBill = (id) => api(`/sessions/${id}/bill`, { method: 'POST' });
// Owner/manager only: a party walked out, write the unpaid orders off and free the table.
export const closeWithoutPayment = (id) => api(`/sessions/${id}/close`, { method: 'POST', body: {} });

/** Name and rates for the printed bill (floor roles may read it). */
export const useRestaurant = () => useQuery({ ...offlineFirst(), queryKey: ['restaurant', 'info'], queryFn: () => api('/restaurant').then((r) => r.restaurant), staleTime: 5 * 60_000 });

export const postPayment = (body) => api('/payments', { method: 'POST', body });

export const requestRefund = (body) => api('/refunds', { method: 'POST', body });
export const decideRefund = (id, decision, body) => api(`/refunds/${id}/${decision}`, { method: 'PATCH', body });
/** Refunds asked for one payment, newest first (status chips under the paid orders). */
export const useRefunds = (paymentId) =>
  useQuery({ ...offlineFirst(), queryKey: ['refunds', 'payment', paymentId], queryFn: () => api(`/refunds?paymentId=${paymentId}&limit=100`).then((r) => r.items), enabled: Boolean(paymentId) });

// The staff order DTO carries `paymentId` of a paid order, so refunds can be raised from ANY device. The payments taken
// on this device are still remembered for the tab's lifetime (ids, method and amounts only, no secrets) as a fallback for
// orders that came back without a paymentId, and for the method name (the order does not carry it).
const STORE = 'rq.cashier.payments';
const readAll = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE) ?? '{}');
  } catch {
    return {};
  }
};
export const paymentsOf = (sessionId) => readAll()[sessionId] ?? [];
export function rememberPayment(sessionId, payment) {
  const all = readAll();
  all[sessionId] = [...(all[sessionId] ?? []).filter((p) => p.id !== payment.id), payment];
  try {
    sessionStorage.setItem(STORE, JSON.stringify(all));
  } catch {
    // storage full or blocked: the refund shortcut is lost, nothing else is
  }
}

/**
 * What a refund can be raised against: the paid orders grouped by the payment that settled them.
 * `payment` is { id, amount, method? }: the amount is what the server added up for those orders (sum of their totals),
 * overridden by the remembered payment of this device when there is one (it also knows the method).
 * Paid orders with no `paymentId` fall back to the remembered payments' `orderIds`.
 */
export function refundTargets(paidOrders, remembered = []) {
  const known = new Map(remembered.map((p) => [p.id, p]));
  const groups = new Map();
  const add = (id, order) => groups.set(id, [...(groups.get(id) ?? []), order]);
  for (const o of paidOrders) {
    const id = o.paymentId ?? remembered.find((p) => p.orderIds?.includes(o.id))?.id;
    if (id) add(id, o);
  }
  return [...groups].map(([id, orders]) => {
    const mine = known.get(id);
    return { payment: { id, method: mine?.method ?? null, amount: mine?.amount ?? orders.reduce((n, o) => n + o.total, 0) }, orders };
  });
}

/** What may still be refunded on one order: its total minus refunds already asked or approved, and never more than the payment has left. */
export function refundCap(order, refunds, paymentRemaining) {
  const taken = refunds.filter((r) => r.orderId === order.id && ['approved', 'requested'].includes(r.status)).reduce((n, r) => n + r.amount, 0);
  return Math.max(0, Math.min(order.total - taken, paymentRemaining));
}
