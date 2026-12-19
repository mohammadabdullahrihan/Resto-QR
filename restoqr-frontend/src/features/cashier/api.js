import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.js';

// Billing needs the server: nothing here is queued offline (docs/02 §5).

/** Open and billing tables, oldest first (X1). */
export const useSessions = () => useQuery({ queryKey: ['sessions', 'list'], queryFn: () => api('/sessions?limit=200').then((r) => r.items) });

/** One session with its bill. The bill is recomputed by the server on every read, so refetching is always safe. */
export const useSessionBill = (id) => useQuery({ queryKey: ['sessions', 'bill', id], queryFn: () => api(`/sessions/${id}`) });

/** "Open the bill": the session moves to `billing` and the totals are recomputed. Repeating it is harmless. */
export const startBill = (id) => api(`/sessions/${id}/bill`, { method: 'POST' });

/** Name and rates for the printed bill (floor roles may read it). */
export const useRestaurant = () => useQuery({ queryKey: ['restaurant', 'info'], queryFn: () => api('/restaurant').then((r) => r.restaurant), staleTime: 5 * 60_000 });

export const postPayment = (body) => api('/payments', { method: 'POST', body });

export const requestRefund = (body) => api('/refunds', { method: 'POST', body });
export const decideRefund = (id, decision, body) => api(`/refunds/${id}/${decision}`, { method: 'PATCH', body });
/** Refunds asked for one payment, newest first (status chips under the paid orders). */
export const useRefunds = (paymentId) =>
  useQuery({ queryKey: ['refunds', 'payment', paymentId], queryFn: () => api(`/refunds?paymentId=${paymentId}&limit=100`).then((r) => r.items), enabled: Boolean(paymentId) });

// The server has no "payments of this session" read, so the payments taken on this device are remembered for the
// tab's lifetime (ids and amounts only, no secrets): that is what the refund request needs (paymentId).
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
