import Dexie from 'dexie';

// IndexedDB outbox for work done while the staff device has no connection. Each row carries a
// client-generated UUID (clientOrderId) so the server's unique index makes retries idempotent.
export const db = new Dexie('restoqr');
db.version(1).stores({
  outbox: '++id, clientId, status, createdAt', // status: 'pending' | 'failed'
});
// v2: cached menu for offline waiters and slow customer networks. One row per key (e.g. 'staff' or
// 'public:<slug>:<tableId>'), { key, data, savedAt }. Cleared on logout.
db.version(2).stores({
  outbox: '++id, clientId, status, createdAt',
  menuCache: 'key',
});
