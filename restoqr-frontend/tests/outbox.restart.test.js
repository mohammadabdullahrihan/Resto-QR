import { setOnline } from './waiterFixtures.js';

// P4-11: the app is closed or crashes in the middle of a flush. IndexedDB survives, module state (the in-flight pass,
// the registered senders) does not, so "restart" = reset the module registry and import the outbox again.
// Kept in its own file: the first run is left hanging inside a sender on purpose and must not leak into other tests.

const load = async () => {
  vi.resetModules();
  const { db } = await import('../src/lib/offlineDb.js');
  const queue = await import('../src/lib/syncQueue.js');
  return { db, ...queue };
};

beforeEach(() => setOnline(true));
afterEach(() => {
  vi.useRealTimers();
  setOnline(true);
});

describe('outbox: restart in the middle of a flush', () => {
  test('delivered items are not sent again; the undelivered ones (including the one in flight) are, with their original clientId', async () => {
    const first = await load();
    await first.db.outbox.clear();
    const clientIds = [];
    setOnline(false);
    for (let n = 1; n <= 5; n += 1) clientIds.push(await first.enqueue('order', { n }));

    const sentBefore = [];
    first.registerSenders({
      order: async (p, clientId) => {
        sentBefore.push({ n: p.n, clientId });
        if (p.n === 3) await new Promise(() => {}); // the app dies while the server is still answering item 3
      },
    });
    setOnline(true);
    void first.flush();
    await vi.waitFor(() => expect(sentBefore.map((s) => s.n)).toEqual([1, 2, 3]));
    expect((await first.db.outbox.toArray()).map((r) => r.payload.n)).toEqual([3, 4, 5]); // 1 and 2 are gone for good

    // --- restart ---
    const second = await load();
    expect(second.db).not.toBe(first.db);
    const sentAfter = [];
    second.registerSenders({ order: async (p, clientId) => void sentAfter.push({ n: p.n, clientId }) });
    await second.flush();

    expect(sentAfter.map((s) => s.n)).toEqual([3, 4, 5]); // 1 and 2 are not resent
    expect(sentAfter.map((s) => s.clientId)).toEqual(clientIds.slice(2)); // same idempotency keys: the server de-duplicates 3
    expect(sentAfter.find((s) => s.n === 3).clientId).toBe(sentBefore.find((s) => s.n === 3).clientId);
    expect(await second.db.outbox.count()).toBe(0);
  });

  test('a row that was backing off keeps its schedule across a restart', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
    const first = await load();
    await first.db.outbox.clear();
    first.registerSenders({
      order: async () => {
        throw new Error('503');
      },
    });
    await first.enqueue('order', { n: 1 });
    await first.flush();
    const [row] = await first.db.outbox.toArray();
    expect(row).toMatchObject({ attempts: 1, nextTryAt: Date.now() + 2000 });

    const second = await load();
    const sent = [];
    second.registerSenders({ order: async (p) => void sent.push(p.n) });
    await second.flush();
    expect(sent).toEqual([]); // still 2 s to wait
    vi.setSystemTime(row.nextTryAt);
    await second.flush();
    expect(sent).toEqual([1]);
    expect(await second.db.outbox.count()).toBe(0);
  });
});
