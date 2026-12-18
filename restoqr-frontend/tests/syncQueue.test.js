import { db } from '../src/lib/offlineDb.js';
import { enqueue, flush, registerSenders } from '../src/lib/syncQueue.js';

beforeEach(async () => {
  await db.outbox.clear();
});

describe('offline outbox', () => {
  test('sends queued items once, keeping a stable clientId', async () => {
    const sent = [];
    registerSenders({ order: async (p, clientId) => void sent.push({ p, clientId }) });
    const clientId = await enqueue('order', { table: 5 });
    await flush();
    expect(sent).toEqual([{ p: { table: 5 }, clientId }]);
    expect(await db.outbox.count()).toBe(0);
  });

  test('a failed send stays queued with backoff', async () => {
    registerSenders({
      order: async () => {
        throw new Error('offline');
      },
    });
    await enqueue('order', { table: 6 });
    await new Promise((r) => setTimeout(r, 50));
    const [row] = await db.outbox.toArray();
    expect(row.status).toBe('pending');
    expect(row.attempts).toBeGreaterThan(0);
    expect(row.nextTryAt).toBeGreaterThan(Date.now());
  });
});
