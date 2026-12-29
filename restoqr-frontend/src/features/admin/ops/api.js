import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../lib/api.js';
import { unsentWork } from '../../../lib/auth.js';
import { useAuthStore } from '../../../stores/authStore.js';

// React Query hooks for the admin ops screens (A0, A5-A9). Query keys start with the area name so the
// realtime layer can invalidate them (CONVENTIONS); the second segment is 'ops' where another screen
// could cache a different shape under the same area.

/** `{a: 1, b: undefined}` -> "?a=1": empty values are left out. */
export function qs(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

const flatPages = (q) => q.data?.pages.flatMap((p) => p.items) ?? [];
export const itemsOf = flatPages;

const paged = (path, params) => ({
  initialPageParam: undefined,
  queryFn: ({ pageParam }) => api(`${path}${qs({ ...params, cursor: pageParam })}`),
  getNextPageParam: (last) => last.nextCursor ?? undefined,
});

// ---- dashboard ------------------------------------------------------------------------------

const MAX_PAGES = 5;

/** Today's orders (Dhaka day) counted per status. Counting only: every money figure comes from the report. */
export async function fetchTodayOrders(day) {
  const since = new Date(`${day}T00:00:00+06:00`).toISOString();
  const counts = {};
  let total = 0;
  let cursor;
  for (let i = 0; i < MAX_PAGES; i += 1) {
    const page = await api(`/orders${qs({ since, limit: 200, cursor })}`);
    for (const o of page.items) {
      counts[o.status] = (counts[o.status] ?? 0) + 1;
      total += 1;
    }
    cursor = page.nextCursor;
    if (!cursor) return { counts, total, truncated: false };
  }
  return { counts, total, truncated: true };
}

export const useTodayOrders = (day) => useQuery({ queryKey: ['orders', 'ops', 'today', day], queryFn: () => fetchTodayOrders(day) });

/** Orders still waiting for a waiter to confirm them (any day). */
export const usePlacedOrders = () =>
  useQuery({
    queryKey: ['orders', 'ops', 'placed'],
    queryFn: () => api(`/orders${qs({ status: 'placed', limit: 200 })}`).then((r) => ({ count: r.items.length, more: !!r.nextCursor })),
  });

export const useOpenSessions = () =>
  useQuery({ queryKey: ['sessions', 'ops', 'open'], queryFn: () => api(`/sessions${qs({ limit: 200 })}`).then((r) => r.items.length) });

export const usePendingRefundCount = () =>
  useQuery({
    queryKey: ['refunds', 'ops', 'pending-count'],
    queryFn: () => api(`/refunds${qs({ status: 'requested', limit: 100 })}`).then((r) => ({ count: r.items.length, more: !!r.nextCursor })),
  });

// ---- reports --------------------------------------------------------------------------------

export const useSalesReport = ({ from, to }, enabled = true) =>
  useQuery({ queryKey: ['reports', 'sales', from, to], queryFn: () => api(`/reports/sales${qs({ from, to })}`), enabled });

export const useTopItems = ({ from, to }, enabled = true) =>
  useQuery({ queryKey: ['reports', 'top-items', from, to], queryFn: () => api(`/reports/top-items${qs({ from, to, limit: 10 })}`).then((r) => r.items), enabled });

// ---- audit ----------------------------------------------------------------------------------

export const useAudit = (filters, enabled = true) => useInfiniteQuery({ queryKey: ['audit', 'ops', filters], ...paged('/audit', { ...filters, limit: 30 }), enabled });

// ---- guests' ratings (D94) -------------------------------------------------------------------

export const useFeedback = () => useInfiniteQuery({ queryKey: ['feedback', 'ops', 'list'], ...paged('/feedback', { limit: 20 }) });
export const useFeedbackSummary = () => useQuery({ queryKey: ['feedback', 'ops', 'summary'], queryFn: async () => (await api('/feedback/summary')).summary });

// ---- refunds (A5) ---------------------------------------------------------------------------

export const useRefunds = (status) => useInfiniteQuery({ queryKey: ['refunds', 'ops', 'list', status], ...paged('/refunds', { status, limit: 20 }) });

/** The order a refund belongs to, for its number. Cached separately so a socket refresh does not refetch it. */
export const useOrderBrief = (id) =>
  useQuery({ queryKey: ['refunds', 'ops', 'order', id], queryFn: () => api(`/orders/${id}`).then((r) => ({ orderNo: r.order.orderNo })), staleTime: 300_000 });

export function useDecideRefund() {
  const qc = useQueryClient();
  return useMutation({
    gcTime: 0, // PINs / temporary passwords must not linger in the mutation cache
    mutationFn: ({ id, decision, approverId, pin, note }) =>
      api(`/refunds/${id}/${decision === 'approved' ? 'approve' : 'deny'}`, { method: 'PATCH', body: { approverId, pin, ...(note && { note }) } }).then((r) => r.refund),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['refunds'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}

// ---- staff (A8) -----------------------------------------------------------------------------

export const useUsers = ({ role, active }) => useInfiniteQuery({ queryKey: ['users', 'ops', 'list', { role, active }], ...paged('/users', { role, active, limit: 50 }) });

/** Everyone (up to 100), to turn ids into names on the refund and audit screens. */
export const useUserDirectory = () =>
  useQuery({ queryKey: ['users', 'ops', 'directory'], queryFn: () => api(`/users${qs({ limit: 100 })}`).then((r) => r.items), staleTime: 60_000 });

function useUserMutation(fn) {
  const qc = useQueryClient();
  return useMutation({
    gcTime: 0, // PINs / temporary passwords must not linger in the mutation cache
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['refunds', 'approvers'] });
    },
  });
}

export const useCreateUser = () => useUserMutation((body) => api('/users', { method: 'POST', body }));
export const useUpdateUser = () => useUserMutation(({ id, ...body }) => api(`/users/${id}`, { method: 'PATCH', body }).then((r) => r.user));
export const useResetPin = () => useUserMutation(({ id, pin }) => api(`/users/${id}/reset-pin`, { method: 'POST', body: { pin } }));
export const useSetUserActive = () => useUserMutation(({ id, active }) => api(`/users/${id}/${active ? 'reactivate' : 'deactivate'}`, { method: 'POST' }));

// ---- settings (A9) --------------------------------------------------------------------------

export const useRestaurant = () => useQuery({ queryKey: ['restaurant', 'ops'], queryFn: () => api('/restaurant').then((r) => r.restaurant) });

export function useUpdateRestaurant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => api('/restaurant', { method: 'PATCH', body }).then((r) => r.restaurant),
    onSuccess: (restaurant) => {
      qc.setQueryData(['restaurant', 'ops'], restaurant);
      qc.invalidateQueries({ queryKey: ['restaurant'] });
    },
  });
}

// ---- subscription (A10, D67) ----------------------------------------------------------------

export const subscriptionKey = ['subscription', 'ops'];

/** { plan, subscriptionStatus, paidUntil, fee, payNumber, methods, periodDays, payments }: the fee and the pay number come from the server. */
export const useSubscription = () => useQuery({ queryKey: subscriptionKey, queryFn: () => api('/subscription') });

/** Submit a TrxID. Resolves to the new payment; the page is refetched either way (a PAYMENT_PENDING answer means one is already waiting). */
export function useSubmitPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => api('/subscription/payments', { method: 'POST', body }).then((r) => r.payment),
    onSettled: () => qc.invalidateQueries({ queryKey: ['subscription'] }),
  });
}

// ---- outlets (A11, D71) ---------------------------------------------------------------------

/** { outlets: [{ id, name, slug, isCurrent, subscriptionStatus, paidUntil }] }: a stand-alone restaurant gets just itself. Owner only (`enabled` keeps others from asking). */
export const useOutlets = (enabled = true) => useQuery({ queryKey: ['outlets', 'list'], queryFn: () => api('/outlets'), staleTime: 60_000, enabled });

/** Today's { outlets: [{ id, name, orders, gross, refunds, net, openTables }], totals } of every outlet of the group (Dhaka day, paisa). */
export const useOutletOverview = (enabled = true) => useQuery({ queryKey: ['outlets', 'overview'], queryFn: () => api('/outlets/overview'), enabled });

/** The group's sales for Dhaka days `from`..`to`: { from, to, totals, outlets: [{ id, name, orders, gross, refunds, net }], byDay }. */
export const useOutletReport = ({ from, to }, enabled = true) =>
  useQuery({ queryKey: ['outlets', 'report', from, to], queryFn: () => api(`/outlets/report${qs({ from, to })}`), enabled });

/**
 * Move this account to another outlet. The answer is a new session like a login's: the in-memory access token and user are replaced (never
 * stored anywhere else), the live connection and the offline menu copy of the old outlet are dropped, the whole query cache is cleared (nothing
 * of the old outlet may show in the new one) and the owner lands on /admin. Work still queued on this device for the old outlet stops the switch
 * (`OUTBOX_PENDING`): it would be sent to the wrong restaurant.
 */
export function useSwitchOutlet() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    gcTime: 0,
    mutationFn: async (restaurantId) => {
      if ((await unsentWork()) > 0) throw Object.assign(new Error('Unsent work'), { code: 'OUTBOX_PENDING' });
      return api('/outlets/switch', { method: 'POST', body: { restaurantId } });
    },
    onSuccess: async (session) => {
      useAuthStore.getState().setSession(session);
      try {
        const [{ getSocket }, { db }] = await Promise.all([import('../../../lib/socket.js'), import('../../../lib/offlineDb.js')]);
        await db.menuCache.clear();
        const socket = getSocket();
        // The server drops the owner's sockets on a switch, and they joined the old outlet's rooms. Connect again now: the handshake reads the
        // CURRENT token from the auth store (set just above), and the staff layout's listeners stay attached to this same instance.
        socket.disconnect();
        socket.connect();
      } catch {
        // IndexedDB or the socket is unavailable: nothing cached there either
      }
      navigate('/admin');
      qc.clear();
    },
  });
}

/** Copy another outlet's menu into the CURRENT one (merge only). Resolves to { categoriesCreated, itemsCreated, itemsSkipped }. */
export function useCopyMenu() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (fromRestaurantId) => api('/outlets/copy-menu', { method: 'POST', body: { fromRestaurantId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['menu'] }),
  });
}
