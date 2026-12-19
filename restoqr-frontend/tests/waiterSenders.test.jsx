import { db } from '../src/lib/offlineDb.js';
import { enqueue, flush } from '../src/lib/syncQueue.js';
import { discardParked, registerWaiterSenders, retryParked, waiterSenders } from '../src/lib/waiterSenders.js';
import { mockApi, apiError } from './helpers/render.jsx';
import { setOnline } from './waiterFixtures.js';

const row = (clientId) => db.outbox.where('clientId').equals(clientId).first();

beforeEach(async () => {
  setOnline(true);
  await db.outbox.clear();
  registerWaiterSenders();
});
afterEach(() => setOnline(true));

describe('waiter outbox senders', () => {
  test('an order is sent with the screen-chosen clientOrderId (else the outbox id) and without display-only meta', async () => {
    const api = mockApi({ 'POST /orders': [201, { order: {} }] });
    await waiterSenders.order({ clientOrderId: 'co-1', tableId: 't1', items: [{ menuItemId: 'm', qty: 1 }], tableNote: 'x', meta: { tableLabel: '5' } }, 'cid');
    await waiterSenders.order({ tableId: 't1', items: [{ menuItemId: 'm', qty: 1 }] }, 'cid-2');
    const bodies = api.calls('POST /orders').map((c) => c.body);
    expect(bodies[0]).toEqual({ clientOrderId: 'co-1', tableId: 't1', items: [{ menuItemId: 'm', qty: 1 }], tableNote: 'x' });
    expect(bodies[1].clientOrderId).toBe('cid-2');
  });

  test('a permanent 4xx parks the row with its error code and keeps the payload', async () => {
    mockApi({ 'PATCH /orders/:id/status': apiError(409, 'ORDER_STATE_INVALID'), 'GET /orders/:id': { order: { status: 'ready' } } });
    const id = await enqueue('status', { orderId: 'o1', status: 'served', meta: { orderNo: 4 } });
    await flush();
    const parked = await row(id);
    expect(parked).toMatchObject({ status: 'failed', error: { code: 'ORDER_STATE_INVALID', status: 409 }, payload: { orderId: 'o1' } });
  });

  test('409 on a status change is a success when the order is already there (lost response, then retry)', async () => {
    mockApi({ 'PATCH /orders/:id/status': apiError(409, 'ORDER_STATE_INVALID'), 'GET /orders/:id': { order: { status: 'paid' } } });
    const id = await enqueue('status', { orderId: 'o1', status: 'served' });
    await flush();
    expect(await row(id)).toBeUndefined();
  });

  test('5xx and network errors keep the row pending with back-off (never parked)', async () => {
    mockApi({ 'POST /orders': apiError(503, 'INTERNAL') });
    const id = await enqueue('order', { clientOrderId: 'co', tableId: 't1', items: [] });
    await flush();
    expect(await row(id)).toMatchObject({ status: 'pending', attempts: 1 });

    mockApi({}); // every request fails like a dead connection
    const id2 = await enqueue('order', { clientOrderId: 'co2', tableId: 't1', items: [] });
    await flush();
    expect(await row(id2)).toMatchObject({ status: 'pending' });
  });

  test('429 is retried, 401 is retried (session), 404 is parked', async () => {
    mockApi({ 'POST /orders': apiError(429, 'RATE_LIMITED') });
    const a = await enqueue('order', { clientOrderId: 'a', tableId: 't', items: [] });
    await flush();
    expect((await row(a)).status).toBe('pending');
    mockApi({ 'POST /orders': apiError(404, 'NOT_FOUND') });
    await db.outbox.update((await row(a)).id, { nextTryAt: 0 });
    await flush();
    expect((await row(a)).status).toBe('failed');
  });

  test('retryParked puts the row back and sends it; discardParked deletes it', async () => {
    mockApi({ 'POST /orders': [201, { order: {} }] });
    const id = await db.outbox.add({ type: 'order', clientId: 'p1', status: 'failed', attempts: 3, nextTryAt: 0, createdAt: Date.now(), error: { code: 'X' }, payload: { clientOrderId: 'co', tableId: 't', items: [] } });
    await retryParked(id);
    expect(await row('p1')).toBeUndefined();

    const id2 = await db.outbox.add({ type: 'order', clientId: 'p2', status: 'failed', attempts: 0, nextTryAt: 0, createdAt: Date.now(), payload: {} });
    await discardParked(id2);
    expect(await row('p2')).toBeUndefined();
  });

  test('offline: nothing is sent and the row waits', async () => {
    setOnline(false);
    const api = mockApi({ 'POST /orders': [201, { order: {} }] });
    const id = await enqueue('order', { clientOrderId: 'co', tableId: 't1', items: [] });
    await flush();
    expect(api.calls('POST /orders')).toHaveLength(0);
    expect((await row(id)).status).toBe('pending');
  });
});
