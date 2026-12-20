import { act, renderHook, screen, waitFor } from '@testing-library/react';
import i18n from '../src/i18n/index.js';
import QueuePanel from '../src/features/waiter/QueuePanel.jsx';
import { logout } from '../src/lib/auth.js';
import { db } from '../src/lib/offlineDb.js';
import { enqueue, flush, registerSenders, startSyncTriggers, usePendingCount } from '../src/lib/syncQueue.js';
import { registerWaiterSenders, useWaiterOutbox } from '../src/lib/waiterSenders.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { apiError, mockApi, renderScreen } from './helpers/render.jsx';
import { setOnline } from './waiterFixtures.js';

// P4-11: the offline outbox end to end (docs/02 §2.2, docs/04 §8). fake-indexeddb stands in for IndexedDB; the network is
// either a recording fake sender (queue mechanics) or the real waiter senders over a faked fetch (what is really sent).

const MIN = 60_000;
const rows = () => db.outbox.orderBy('id').toArray();
const byClientId = (clientId) => db.outbox.where('clientId').equals(clientId).first();
const signIn = (id, accessToken = `token-${id}`) =>
  useAuthStore.setState({ user: { id, role: 'waiter', name: id }, accessToken, status: 'authenticated', limited: null });
const order = (n) => ({ clientOrderId: `co-${n}`, tableId: 't1', items: [{ menuItemId: 'm1', qty: 1 }], meta: { tableLabel: '5' } });

/** A sender that records successful deliveries; `failOn(n)` may throw to simulate a failure for item n. */
function recorder(failOn = () => false) {
  const delivered = [];
  const attempts = [];
  const send = async (payload, clientId) => {
    attempts.push(payload.n);
    const err = failOn(payload.n);
    if (err) throw err;
    delivered.push({ n: payload.n, clientId });
  };
  return { send, delivered, attempts };
}

beforeEach(async () => {
  vi.useRealTimers();
  setOnline(true);
  await db.outbox.clear();
  signIn('A');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setOnline(true);
  useAuthStore.getState().clear();
});

describe('P4-11 outbox: offline, then reconnect', () => {
  test('items queued offline are delivered exactly once each when the connection returns, however many triggers fire', async () => {
    const r = recorder();
    registerSenders({ order: r.send });
    setOnline(false);
    const pending = renderHook(() => usePendingCount());
    const ids = [];
    for (const n of [1, 2, 3]) ids.push(await enqueue('order', { n }));
    await flush(); // offline: a no-op
    expect(r.attempts).toEqual([]);
    expect(await db.outbox.where('status').equals('pending').count()).toBe(3);
    await waitFor(() => expect(pending.result.current).toBe(3));

    const stop = startSyncTriggers();
    setOnline(true);
    // the browser fires several triggers at once: online, tab visible, a manual flush
    window.dispatchEvent(new Event('online'));
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.all([flush(), flush()]);
    stop();

    expect(r.delivered.map((d) => d.n)).toEqual([1, 2, 3]);
    expect(r.delivered.map((d) => d.clientId)).toEqual(ids); // stable clientId = the server's idempotency key
    expect(await rows()).toEqual([]);
    await waitFor(() => expect(pending.result.current).toBe(0));
    // later triggers find nothing to send
    await flush();
    expect(r.attempts).toEqual([1, 2, 3]);
  });

  test('the 30 s timer retries an item whose back-off has passed, and does not send before that', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    let failing = true;
    const r = recorder(() => failing && new Error('503'));
    registerSenders({ order: r.send });
    const stop = startSyncTriggers();
    await enqueue('order', { n: 1 });
    await flush();
    expect(r.attempts).toEqual([1]); // first try failed; back-off 2 s

    failing = false;
    await act(() => vi.advanceTimersByTimeAsync(30_000)); // the interval fires after the 2 s back-off
    await flush(); // let the pass the timer started finish
    stop();
    expect(r.delivered.map((d) => d.n)).toEqual([1]);
    expect(await rows()).toEqual([]);
  });

  test('an item queued while a pass is running is delivered by the same `await flush()` (no wait for the 30 s timer)', async () => {
    let release;
    const gate = new Promise((res) => (release = res));
    const delivered = [];
    registerSenders({
      order: async (p) => {
        if (p.n === 1) await gate;
        delivered.push(p.n);
      },
    });
    await enqueue('order', { n: 1 }); // its pass is now blocked inside the sender
    await waitFor(async () => expect(await db.outbox.count()).toBe(1));
    const second = enqueue('order', { n: 2 }); // arrives mid-pass
    release();
    await second;
    await flush();
    expect(delivered).toEqual([1, 2]);
    expect(await rows()).toEqual([]);
  });
});

describe('P4-11 outbox: idempotent replay', () => {
  test('a lost response then an HTTP 200 replay: the same clientOrderId is sent twice and the item is cleared', async () => {
    registerWaiterSenders();
    let calls = 0;
    const net = mockApi({
      'POST /orders': () => {
        calls += 1;
        if (calls === 1) throw new TypeError('connection lost after the server saved the order'); // the client never saw the 201
        return [200, { order: { id: 'o1' }, replayed: true }]; // the server recognises the key and answers with the stored order
      },
    });
    const id = await enqueue('order', order(1));
    await flush();
    expect(await byClientId(id)).toMatchObject({ status: 'pending', attempts: 1 }); // network error: kept, backing off

    await db.outbox.update((await byClientId(id)).id, { nextTryAt: 0 });
    await flush();
    expect(await rows()).toEqual([]);
    const sent = net.calls('POST /orders').map((c) => c.body.clientOrderId);
    expect(sent).toEqual(['co-1', 'co-1']);
  });

  test('an immediate 200 replay clears the item without a second request', async () => {
    registerWaiterSenders();
    const net = mockApi({ 'POST /orders': [200, { order: { id: 'o1' } }] });
    await enqueue('order', order(2));
    await flush();
    expect(await rows()).toEqual([]);
    expect(net.calls('POST /orders')).toHaveLength(1);
  });

  test('a status change the server already applied (409, order already at or past the target) counts as delivered', async () => {
    registerWaiterSenders();
    mockApi({ 'PATCH /orders/:id/status': apiError(409, 'ORDER_STATE_INVALID'), 'GET /orders/:id': { order: { status: 'served' } } });
    await enqueue('status', { orderId: 'o9', status: 'served' });
    await flush();
    expect(await rows()).toEqual([]);
  });
});

describe('P4-11 outbox: server errors back off', () => {
  test('5xx backs off 2^n seconds and caps at 5 minutes; nothing is sent before the due time', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
    const r = recorder(() => new Error('503'));
    registerSenders({ order: r.send });
    const id = await enqueue('order', { n: 1 });

    const delays = [];
    for (let attempt = 1; attempt <= 12; attempt += 1) {
      await flush();
      const row = await byClientId(id);
      expect(row).toMatchObject({ status: 'pending', attempts: attempt });
      delays.push(row.nextTryAt - Date.now());
      const sentBefore = r.attempts.length;
      vi.setSystemTime(row.nextTryAt - 1); // one millisecond early: still backing off
      await flush();
      expect(r.attempts).toHaveLength(sentBefore);
      vi.setSystemTime(row.nextTryAt); // due
    }
    expect(delays).toEqual([2, 4, 8, 16, 32, 64, 128, 256, 300, 300, 300, 300].map((s) => s * 1000));
    expect(Math.max(...delays)).toBe(5 * MIN);
    expect(await db.outbox.count()).toBe(1); // never dropped on server errors
  });

  test('real 5xx and 429 answers from the API keep the row pending (never parked), then it delivers when the server recovers', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
    registerWaiterSenders();
    const answers = [apiError(503, 'INTERNAL'), apiError(502, 'INTERNAL'), apiError(429, 'RATE_LIMITED'), [201, { order: { id: 'o1' } }]];
    mockApi({ 'POST /orders': () => answers.shift() });
    const id = await enqueue('order', order(3));
    for (let i = 1; i <= 3; i += 1) {
      await flush();
      const row = await byClientId(id);
      expect(row).toMatchObject({ status: 'pending', attempts: i });
      vi.setSystemTime(row.nextTryAt);
    }
    await flush();
    expect(await rows()).toEqual([]);
  });
});

describe('P4-11 outbox: a permanent 4xx is parked and shown', () => {
  test('the row is kept as failed with its error code, nothing is lost, and the items behind it still go out', async () => {
    registerWaiterSenders();
    const net = mockApi({
      'POST /orders': (_url, _init, body) => (body.clientOrderId === 'co-bad' ? apiError(400, 'VALIDATION_ERROR') : [201, { order: { id: 'o' } }]),
    });
    const bad = await enqueue('order', { ...order(0), clientOrderId: 'co-bad' });
    const good = await enqueue('order', order(5));
    await flush();

    expect(await byClientId(bad)).toMatchObject({ status: 'failed', error: { code: 'VALIDATION_ERROR', status: 400 }, payload: { clientOrderId: 'co-bad' } });
    // the parked row does not hold the queue: the follow-up pass (250 ms after parking) delivers the next one
    await waitFor(async () => expect(await byClientId(good)).toBeUndefined());
    expect(net.calls('POST /orders').filter((c) => c.body.clientOrderId === 'co-bad')).toHaveLength(1); // parked rows are not retried
    expect((await rows()).map((r) => r.clientId)).toEqual([bad]);
  });

  test('surfaced to the user: counted as failed (not pending) in the outbox hook, and the waiter queue panel shows "not synced" with Review', async () => {
    registerWaiterSenders();
    mockApi({ 'POST /orders': apiError(404, 'NOT_FOUND') });
    const pendingHook = renderHook(() => usePendingCount());
    const id = await enqueue('order', { ...order(6), meta: { tableLabel: '9', lines: [{ name: 'বিরিয়ানি', qty: 2 }] } });
    await flush();

    const outbox = renderHook(() => useWaiterOutbox());
    await waitFor(() => expect(outbox.result.current.failed.map((r) => r.clientId)).toEqual([id]));
    expect(outbox.result.current.pending).toEqual([]);
    expect(pendingHook.result.current).toBe(0); // the badge counts waiting work; the parked row has its own banner

    renderScreen(<QueuePanel />, { user: { role: 'waiter' } });
    expect(await screen.findByText(i18n.t('offline.failed'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: i18n.t('offline.review') })).toBeInTheDocument();
  });

  test('a 408 is retried, other 4xx are parked', async () => {
    registerWaiterSenders();
    // a bare 408 is an ApiError with status 408: worth another try
    mockApi({ 'POST /orders': apiError(408, 'TIMEOUT') });
    const a = await enqueue('order', order(7));
    await flush();
    expect(await byClientId(a)).toMatchObject({ status: 'pending', attempts: 1 });
    mockApi({ 'POST /orders': apiError(422, 'VALIDATION_ERROR') });
    await db.outbox.update((await byClientId(a)).id, { nextTryAt: 0 });
    await flush();
    expect((await byClientId(a)).status).toBe('failed');
  });

  test('the kitchen sender drops a move the server has moved past (409) but retries auth/timeout answers', async () => {
    await import('../src/features/kitchen/api.js'); // registers the kitchenStatus sender
    mockApi({ 'PATCH /orders/:id/status': apiError(409, 'ORDER_STATE_INVALID') });
    await enqueue('kitchenStatus', { id: 'o1', status: 'preparing' });
    await flush();
    expect(await rows()).toEqual([]);

    mockApi({ 'PATCH /orders/:id/status': apiError(408, 'TIMEOUT') });
    const id = await enqueue('kitchenStatus', { id: 'o2', status: 'preparing' });
    await flush();
    expect(await byClientId(id)).toMatchObject({ status: 'pending', attempts: 1 });
  });
});

describe('P4-11 outbox: 100 queued items', () => {
  const queue100 = async () => {
    setOnline(false);
    for (let n = 1; n <= 100; n += 1) await enqueue('order', { n });
    expect(await db.outbox.count()).toBe(100);
  };

  test('are delivered in the order they were queued, each exactly once', async () => {
    const r = recorder();
    registerSenders({ order: r.send });
    await queue100();
    setOnline(true);
    await flush();
    expect(r.delivered.map((d) => d.n)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(new Set(r.delivered.map((d) => d.clientId)).size).toBe(100);
    expect(await rows()).toEqual([]);
  });

  test('a failure in the middle stops the pass (no later item overtakes it); the retry resumes in order', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
    let down = true;
    const r = recorder((n) => n === 41 && down && new Error('503'));
    registerSenders({ order: r.send });
    await queue100();
    setOnline(true);
    await flush();
    expect(r.delivered.map((d) => d.n)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(r.attempts).toHaveLength(41); // 42..100 were not even tried
    expect(await db.outbox.count()).toBe(60);

    down = false;
    await flush(); // still backing off
    expect(r.attempts).toHaveLength(41);
    vi.setSystemTime(Date.now() + 5 * MIN);
    await flush();
    expect(r.delivered.map((d) => d.n)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(await rows()).toEqual([]);
  });
});

describe('P4-11 outbox: sign-out and shared devices', () => {
  test('an item queued by user A is never sent with user B\'s token; it waits until A signs back in', async () => {
    registerWaiterSenders();
    const net = mockApi({ 'POST /orders': [201, { order: { id: 'o1' } }] });
    const bearers = () => net.mock.calls.map(([, init]) => init.headers.Authorization);
    setOnline(false);
    const id = await enqueue('order', order(8));
    expect((await byClientId(id)).ownerId).toBe('A');

    // forced sign-out (session expired) keeps the queue; another person signs in on the same device
    useAuthStore.getState().clear();
    signIn('B');
    setOnline(true);
    await flush();
    expect(net.calls('POST /orders')).toHaveLength(0);
    expect(await byClientId(id)).toMatchObject({ status: 'pending', ownerId: 'A' });

    // B's own work still goes out, with B's token
    const mine = await enqueue('order', order(9));
    await flush();
    expect(await byClientId(mine)).toBeUndefined();
    expect(bearers()).toEqual(['Bearer token-B']);
    expect(net.calls('POST /orders').map((c) => c.body.clientOrderId)).toEqual(['co-9']);

    // A comes back: now A's order is sent, with A's token
    signIn('A');
    await flush();
    expect(await rows()).toEqual([]);
    expect(bearers()).toEqual(['Bearer token-B', 'Bearer token-A']);
    expect(net.calls('POST /orders').map((c) => c.body.clientOrderId)).toEqual(['co-9', 'co-8']);
  });

  test('explicit logout clears the outbox (pending and parked rows), so the next user can never send it', async () => {
    registerWaiterSenders();
    const net = mockApi({ 'POST /auth/logout': [204, undefined], 'POST /orders': [201, { order: { id: 'o' } }] });
    setOnline(false);
    await enqueue('order', order(10));
    await db.outbox.add({ type: 'order', clientId: 'parked', ownerId: 'A', status: 'failed', attempts: 1, nextTryAt: 0, createdAt: Date.now(), payload: order(11) });
    expect(await db.outbox.count()).toBe(2);

    await logout();
    expect(await rows()).toEqual([]);
    expect(useAuthStore.getState().status).toBe('anonymous');

    signIn('B');
    setOnline(true);
    await flush();
    expect(net.calls('POST /orders')).toHaveLength(0);
  });

  test('logout still wipes the outbox when the server cannot be reached', async () => {
    registerWaiterSenders();
    mockApi({}); // every request fails like a dead connection
    setOnline(false);
    await enqueue('order', order(12));
    await logout();
    expect(await rows()).toEqual([]);
    expect(localStorage.getItem('rq.logoutPending')).toBe('1'); // the server-side logout is retried later
    localStorage.removeItem('rq.logoutPending');
  });
});
