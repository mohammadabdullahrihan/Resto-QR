import { useEffect, useSyncExternalStore } from 'react';
import { db } from './offlineDb.js';

const MAX_BACKOFF_MS = 5 * 60_000;
const listeners = new Set();
let pending = 0;
let inflight = null;
let senders = {}; // type -> async (payload, clientId) => void; throw to retry

const emit = () => listeners.forEach((l) => l());
async function refreshCount() {
  pending = await db.outbox.where('status').equals('pending').count();
  emit();
}

/** Register how each outbox item type is sent to the server (week 4+: 'order'). */
export function registerSenders(map) {
  senders = { ...senders, ...map };
}

export async function enqueue(type, payload) {
  const clientId = crypto.randomUUID();
  await db.outbox.add({ type, payload, clientId, status: 'pending', attempts: 0, nextTryAt: 0, createdAt: Date.now() });
  await refreshCount();
  flush();
  return clientId;
}

/** Send pending items in order. Failures back off exponentially; the first failure stops the pass.
 *  Concurrent callers share one pass, so `await flush()` always resolves after the work is done. */
export function flush() {
  if (!navigator.onLine) return Promise.resolve();
  inflight ??= runPass().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function runPass() {
  try {
    const items = await db.outbox.where('status').equals('pending').sortBy('createdAt');
    for (const item of items) {
      if (item.nextTryAt > Date.now()) continue;
      const send = senders[item.type];
      if (!send) continue;
      try {
        await send(item.payload, item.clientId);
        await db.outbox.delete(item.id);
      } catch {
        const attempts = item.attempts + 1;
        await db.outbox.update(item.id, {
          attempts,
          nextTryAt: Date.now() + Math.min(1000 * 2 ** attempts, MAX_BACKOFF_MS),
        });
        break;
      }
    }
  } finally {
    await refreshCount();
  }
}

/** Sync triggers. iOS Safari has no Background Sync, so: online event + foreground + 30s timer. */
export function startSyncTriggers() {
  const onVisible = () => document.visibilityState === 'visible' && flush();
  window.addEventListener('online', flush);
  document.addEventListener('visibilitychange', onVisible);
  const timer = setInterval(flush, 30_000);
  refreshCount();
  return () => {
    window.removeEventListener('online', flush);
    document.removeEventListener('visibilitychange', onVisible);
    clearInterval(timer);
  };
}

const subscribe = (cb) => (listeners.add(cb), () => listeners.delete(cb));
export const usePendingCount = () => useSyncExternalStore(subscribe, () => pending);

const onlineSub = (cb) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};
export const useOnline = () => useSyncExternalStore(onlineSub, () => navigator.onLine);

export function useSyncTriggers() {
  useEffect(() => startSyncTriggers(), []);
}
