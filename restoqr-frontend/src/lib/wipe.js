import { queryClient } from './queryClient.js';

const PAYMENTS_KEY = 'rq.cashier.payments';

/**
 * Remove what one user's session left on this (possibly shared) device. Loaded pieces are imported on demand so
 * Dexie and socket.io stay out of the customer bundle.
 *  - `outbox: false` keeps queued offline work: a forced sign-out (expired/revoked session) must not silently
 *    destroy orders the waiter already took; rows are stamped with their owner and only that user's session sends them.
 *  - explicit logout passes `outbox: true` (04 §5.9).
 */
export async function wipeLocalState({ outbox = false } = {}) {
  queryClient.clear(); // lists/bills of the previous user must never show for the next one
  try {
    sessionStorage.removeItem(PAYMENTS_KEY);
  } catch {
    // storage blocked: nothing to remove
  }
  try {
    const [{ disconnectSocket }, { db }] = await Promise.all([import('./socket.js'), import('./offlineDb.js')]);
    disconnectSocket();
    await db.menuCache.clear();
    if (outbox) await db.outbox.clear();
  } catch {
    // IndexedDB unavailable: nothing cached there either
  }
}
