import { useCallback, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api.js';
import { useAuthStore } from '../../../stores/authStore.js';
import { KEYS } from '../catalog/api.js';
import { GUIDE_DEFAULT, guideKey, readGuide, subscribeGuide, writeGuide } from './guideState.js';

// The five steps of the first-run guide (docs/02 A12), in the order a new owner does them.
//   `to`  the page where the step is done (the button);
//   `nav` the sidebar entry that gets the soft ring while the step is next (null: that page has no sidebar entry);
//   `auto` true when the app can tell by itself, from data it already loads; the QR sheet cannot be known, so the owner ticks it.
export const GUIDE_STEPS = [
  { id: 'menu', to: '/admin/menu', nav: '/admin/menu', auto: true },
  { id: 'tables', to: '/admin/tables', nav: '/admin/tables', auto: true },
  { id: 'qr', to: '/admin/tables/print', nav: '/admin/tables', auto: false },
  { id: 'staff', to: '/admin/staff', nav: '/admin/staff', auto: true },
  { id: 'order', to: '/staff/waiter/new', nav: null, auto: true },
];

const SOON = 30_000;

/**
 * The owner's checklist: which of the five steps are done, which is next, and whether the guide is closed. Only the owner has it (the hook is
 * inert for every other role and makes no request). The lists come from the endpoints the menu, tables, staff and dashboard screens already call (same
 * query keys, so they share one cache); the only new read is "does any order exist" (`GET /orders?limit=1`, an existing route). While the owner has
 * closed the guide nothing is fetched. `ready` is false until all four reads answered: the card and the bar stay hidden rather than guess.
 */
export function useGuideProgress() {
  const user = useAuthStore((s) => s.user);
  const owner = user?.role === 'owner';
  const key = owner ? guideKey(user.id, user.restaurantId) : null;
  const stored = useSyncExternalStore(subscribeGuide, () => (key ? readGuide(key) : GUIDE_DEFAULT));
  const enabled = owner && !stored.dismissed;

  const items = useQuery({ queryKey: KEYS.items, queryFn: () => api('/menu/items').then((r) => r.items), enabled, staleTime: SOON });
  const tables = useQuery({ queryKey: KEYS.tables, queryFn: () => api('/tables').then((r) => r.items), enabled, staleTime: SOON });
  const users = useQuery({ queryKey: ['users', 'ops', 'directory'], queryFn: () => api('/users?limit=100').then((r) => r.items), enabled, staleTime: 60_000 });
  const orders = useQuery({ queryKey: ['orders', 'guide', 'any'], queryFn: () => api('/orders?limit=1').then((r) => r.items.length > 0), enabled, staleTime: SOON });

  const done = {
    menu: (items.data ?? []).some((i) => i.isActive !== false && i.isAvailable !== false),
    tables: (tables.data ?? []).some((tb) => tb.isActive !== false),
    qr: stored.qrPrinted,
    staff: (users.data ?? []).some((u) => u.role !== 'owner' && u.isActive !== false),
    order: orders.data === true,
  };
  const steps = GUIDE_STEPS.map((s) => ({ ...s, done: done[s.id] }));
  const doneCount = steps.filter((s) => s.done).length;
  const ready = enabled && [items, tables, users, orders].every((q) => q.isSuccess);
  const complete = doneCount === steps.length;

  const toggleQr = useCallback(() => key && writeGuide(key, { qrPrinted: !readGuide(key).qrPrinted }), [key]);
  const dismiss = useCallback(() => key && writeGuide(key, { dismissed: true }), [key]);
  const reopen = useCallback(() => key && writeGuide(key, { dismissed: false }), [key]);

  return {
    owner,
    dismissed: owner && stored.dismissed,
    ready,
    steps,
    doneCount,
    total: steps.length,
    complete,
    next: steps.find((s) => !s.done) ?? null,
    showCard: ready, // the dashboard card (also shown, as a calm one-liner, when everything is done)
    showBar: ready && !complete, // the slim bar on every admin page
    toggleQr,
    dismiss,
    reopen,
  };
}
