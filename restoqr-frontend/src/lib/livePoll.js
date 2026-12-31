import { useEffect, useRef } from 'react';
import { useSocketStore } from '../stores/socketStore.js';

// Staff screens normally hear about changes over the socket. A host with no socket server (Vercel, shared hosting) builds the
// web app with VITE_REALTIME=off (06 D104): the socket is never opened, the status is 'polling', and every live list refetches
// on this timer instead. The same timer is the fallback when the socket should work but is down.
export const LIVE_POLL_MS = 10_000;

/** True when this build never opens a socket (a function so tests can switch it with vi.stubEnv). */
export const realtimeOff = () => import.meta.env.VITE_REALTIME === 'off';

/** The poll interval for a live list: `false` while the socket is live, `LIVE_POLL_MS` when it is off or down. */
export const useLivePollMs = () => useSocketStore((s) => (s.status === 'down' || s.status === 'polling' ? LIVE_POLL_MS : false));

/** True while lists are kept fresh by polling, i.e. nothing will announce a new item by itself. */
export const usePolling = () => useSocketStore((s) => s.status === 'down' || s.status === 'polling');

/**
 * Calls `onNew(item)` for each item whose id was not in the previous list, but only while `active` (polling): with a live socket
 * the socket event announces it, and doing both would ring twice. The first list only sets the baseline, so opening a screen
 * never rings for what was already there.
 */
export function useNewItems(items, { active, onNew }) {
  const seen = useRef(null);
  const handler = useRef(onNew);
  useEffect(() => {
    handler.current = onNew;
  });
  useEffect(() => {
    if (!items) return;
    if (seen.current && active) for (const item of items) if (!seen.current.has(item.id)) handler.current(item);
    seen.current = new Set(items.map((i) => i.id));
  }, [items, active]);
}
