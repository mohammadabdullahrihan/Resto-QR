import http from 'node:http';
import crypto from 'node:crypto';
import { jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { initSockets, getIo } from '../src/sockets/index.js';
import { signTableToken } from '../src/modules/auth/tokens.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { Order } from '../src/models/Order.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { runUnscoped, runWithTenant } from '../src/utils/tenantContext.js';

const app = createApp();
beforeAll(async () => {
  await startDb();
  await Order.init();
  initSockets(http.createServer());
});
afterAll(async () => {
  getIo()?.close();
  await stopDb();
});
beforeEach(clearDb);
afterEach(() => {
  jest.restoreAllMocks();
  delete process.env.TEST_RATE_LIMIT;
});

const uuid = () => crypto.randomUUID();
const staff = (t, method, path, body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);

async function setup(slug = 'alpha') {
  const w = await makeWorld(request, app, slug);
  const cat = (await staff(w.owner.token, 'post', '/menu/categories', { nameBn: 'ভাত' })).body.category;
  const item = (await staff(w.owner.token, 'post', '/menu/items', { categoryId: cat.id, nameBn: 'খিচুড়ি', price: 15000, variants: [{ name: 'বড়', priceDelta: 5000 }] })).body.item;
  const table = (await staff(w.owner.token, 'post', '/tables', { label: '৫' })).body.table;
  const t2 = (await staff(w.owner.token, 'post', '/tables', { label: '৬' })).body.table;
  const session = async (tbl) => (await request(app).get(`/api/v1/public/r/${slug}/t/${tbl.qrToken}`)).body.sessionToken;
  const body = (over = {}) => ({ clientOrderId: uuid(), items: [{ menuItemId: item.id, qty: 2 }], ...over });
  const post = (token, over) => request(app).post('/api/v1/public/orders').set(bearer(token)).send(body(over));
  return { w, cat, item, table, t2, session, body, post };
}

describe('POST /public/orders', () => {
  test('a customer places an order for their own table; the server prices it; the response is the customer view', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    const res = await s.post(token, { tableNote: 'ঝাল কম', items: [{ menuItemId: s.item.id, qty: 2 }, { menuItemId: s.item.id, variantId: s.item.variants[0].id, qty: 1, note: 'বড়' }] });
    expect(res.status).toBe(201);
    const o = res.body.order;
    expect(o).toMatchObject({ orderNo: 1, status: 'placed', subtotal: 50000, total: 50000, tableNote: 'ঝাল কম', confirmedAt: null });
    expect(o.items.map((i) => [i.name, i.variant, i.unitPrice, i.qty, i.lineTotal])).toEqual([['খিচুড়ি', null, 15000, 2, 30000], ['খিচুড়ি', 'বড়', 20000, 1, 20000]]);
    const text = JSON.stringify(res.body);
    for (const leak of ['restaurantId', 'tableId', 'sessionId', 'clientOrderId', 'confirmedBy', 'menuItemId', '"_id"', '__v', 'source']) expect(text).not.toContain(leak);
  });

  test('the table comes from the token: a tableId in the body is rejected, never used', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    expect((await s.post(token, { tableId: s.t2.id })).status).toBe(400);
    expect((await s.post(token, { restaurantId: 'x' })).status).toBe(400);
    expect((await s.post(token, { status: 'served' })).status).toBe(400);
    expect((await s.post(token, { total: 1 })).status).toBe(400);
    expect(await runUnscoped(() => Order.countDocuments())).toBe(0);
  });

  test('replaying the same clientOrderId returns the original with 200 and creates nothing new', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    const id = uuid();
    const first = await s.post(token, { clientOrderId: id });
    const again = await s.post(token, { clientOrderId: id });
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(again.body.order.id).toBe(first.body.order.id);
    expect(await runUnscoped(() => Order.countDocuments())).toBe(1);
  });

  test.each([
    ['no items', { items: [] }],
    ['31 lines', { items: Array.from({ length: 31 }, () => ({ menuItemId: '64b7f0c2a1b2c3d4e5f60718', qty: 1 })) }],
    ['qty 0', { items: [{ menuItemId: '64b7f0c2a1b2c3d4e5f60718', qty: 0 }] }],
    ['qty 21', { items: [{ menuItemId: '64b7f0c2a1b2c3d4e5f60718', qty: 21 }] }],
    ['a price in the line', { items: [{ menuItemId: '64b7f0c2a1b2c3d4e5f60718', qty: 1, price: 1 }] }],
    ['a name in the line', { items: [{ menuItemId: '64b7f0c2a1b2c3d4e5f60718', qty: 1, nameSnapshot: 'x' }] }],
    ['clientOrderId not a uuid', { clientOrderId: 'order-1' }],
    ['no clientOrderId', { clientOrderId: undefined }],
    ['121-char note', { items: [{ menuItemId: '64b7f0c2a1b2c3d4e5f60718', qty: 1, note: 'x'.repeat(121) }] }],
    ['201-char table note', { tableNote: 'x'.repeat(201) }],
  ])('validation: %s → 400', async (_n, over) => {
    const s = await setup();
    const res = await s.post(await s.session(s.table), over);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('business errors: unknown item 404, sold out 409 with ids, ordering disabled 409', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    expect((await s.post(token, { items: [{ menuItemId: '64b7f0c2a1b2c3d4e5f60718', qty: 1 }] })).status).toBe(404);

    await staff(s.w.owner.token, 'patch', `/menu/items/${s.item.id}/availability`, { isAvailable: false });
    const soldOut = await s.post(token);
    expect(soldOut.status).toBe(409);
    expect(soldOut.body.error).toMatchObject({ code: 'ITEM_UNAVAILABLE', details: { itemIds: [s.item.id] } });

    await staff(s.w.owner.token, 'patch', `/menu/items/${s.item.id}/availability`, { isAvailable: true });
    await staff(s.w.owner.token, 'patch', '/restaurant', { ordersEnabled: false });
    const off = await s.post(token);
    expect(off.status).toBe(409);
    expect(off.body.error.code).toBe('ORDERS_DISABLED');
  });

  test('another restaurant\'s menu item cannot be ordered (404)', async () => {
    const a = await setup();
    const b = await setup('beta');
    expect((await a.post(await a.session(a.table), { items: [{ menuItemId: b.item.id, qty: 1 }] })).status).toBe(404);
  });

  test('requireWaiterConfirm=false: the order is confirmed on arrival', async () => {
    const s = await setup();
    await staff(s.w.owner.token, 'patch', '/restaurant', { requireWaiterConfirm: false });
    const res = await s.post(await s.session(s.table));
    expect(res.body.order.status).toBe('confirmed');
    expect(res.body.order.confirmedAt).toBeTruthy();
  });

  test('emits order:new to the waiters of this restaurant only', async () => {
    const s = await setup();
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    await s.post(await s.session(s.table));
    const sent = spy.mock.calls.filter(([p]) => p.data[0] === 'order:new');
    expect(sent).toHaveLength(1);
    expect([...sent[0][1].rooms]).toEqual([`r:${s.w.restaurant._id}:waiters`]);
  });
});

describe('table token required', () => {
  test('no token, a staff token, a garbage token and a token of an inactive table are all refused', async () => {
    const s = await setup();
    expect((await request(app).post('/api/v1/public/orders').send(s.body())).status).toBe(401);
    expect((await s.post(s.w.owner.token)).status).toBe(401); // staff access token is not a table token
    expect((await s.post('garbage')).status).toBe(401);
    const token = await s.session(s.table);
    await staff(s.w.owner.token, 'patch', `/tables/${s.table.id}`, { isActive: false });
    const res = await s.post(token);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TABLE_TOKEN_INVALID');
  });

  test('a rotated QR kills sessions that were already open', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    await staff(s.w.owner.token, 'post', `/tables/${s.table.id}/rotate-qr`);
    expect((await s.post(token)).status).toBe(401);
  });

  test('a suspended restaurant cannot take orders', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    await runUnscoped(() => Restaurant.updateOne({ _id: s.w.restaurant._id }, { subscriptionStatus: 'suspended' }));
    expect((await s.post(token)).status).toBe(403);
  });
});

describe('GET /public/orders/:id', () => {
  test('a customer reads their own table\'s order; another table\'s order is 404', async () => {
    const s = await setup();
    const mine = await s.session(s.table);
    const other = await s.session(s.t2);
    const placed = (await s.post(mine)).body.order;
    const res = await request(app).get(`/api/v1/public/orders/${placed.id}`).set(bearer(mine));
    expect(res.status).toBe(200);
    expect(res.body.order).toEqual(placed);
    expect((await request(app).get(`/api/v1/public/orders/${placed.id}`).set(bearer(other))).status).toBe(404);
    expect((await request(app).get(`/api/v1/public/orders/${placed.id}`)).status).toBe(401);
    expect((await request(app).get('/api/v1/public/orders/not-an-id').set(bearer(mine))).status).toBe(404);
  });

  test('another restaurant\'s order is 404', async () => {
    const a = await setup();
    const b = await setup('beta');
    const theirs = (await b.post(await b.session(b.table))).body.order;
    expect((await request(app).get(`/api/v1/public/orders/${theirs.id}`).set(bearer(await a.session(a.table)))).status).toBe(404);
  });

  test('progress is visible to the customer once staff move the order along', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    const placed = (await s.post(token)).body.order;
    await runWithTenant(s.w.restaurant._id, () => Order.updateOne({ _id: placed.id, status: 'placed' }, { $set: { status: 'confirmed', confirmedAt: new Date() } }));
    const seen = (await request(app).get(`/api/v1/public/orders/${placed.id}`).set(bearer(token))).body.order;
    expect(seen.status).toBe('confirmed');
    expect(seen.confirmedAt).toBeTruthy();
  });
});

describe('POST /public/orders/:id/cancel', () => {
  test('cancels while placed, tells the waiters, and a repeat is harmless', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    const placed = (await s.post(token)).body.order;
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const res = await request(app).post(`/api/v1/public/orders/${placed.id}/cancel`).set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'cancelled' });
    expect(res.body.order.cancelledAt).toBeTruthy();
    const ev = spy.mock.calls.find(([p]) => p.data[0] === 'order:status');
    expect(ev[0].data[1]).toMatchObject({ id: placed.id, status: 'cancelled' });
    expect((await request(app).post(`/api/v1/public/orders/${placed.id}/cancel`).set(bearer(token))).status).toBe(200);
    expect(await runUnscoped(() => Order.countDocuments({ status: 'cancelled' }))).toBe(1);
  });

  test('after the waiter confirmed it → 409 ORDER_STATE_INVALID and the order is untouched', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    const placed = (await s.post(token)).body.order;
    await runWithTenant(s.w.restaurant._id, () => Order.updateOne({ _id: placed.id, status: 'placed' }, { $set: { status: 'confirmed', confirmedAt: new Date() } }));
    const res = await request(app).post(`/api/v1/public/orders/${placed.id}/cancel`).set(bearer(token));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ORDER_STATE_INVALID');
    expect((await runUnscoped(() => Order.findById(placed.id))).status).toBe('confirmed');
  });

  test('a rejected order cannot be "cancelled" by the customer either', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    const placed = (await s.post(token)).body.order;
    await runWithTenant(s.w.restaurant._id, () => Order.updateOne({ _id: placed.id, status: 'placed' }, { $set: { status: 'rejected', rejectedAt: new Date(), rejectionReasonCode: 'out_of_stock' } }));
    expect((await request(app).post(`/api/v1/public/orders/${placed.id}/cancel`).set(bearer(token))).status).toBe(409);
  });

  test('cannot cancel another table\'s order (404)', async () => {
    const s = await setup();
    const placed = (await s.post(await s.session(s.table))).body.order;
    const res = await request(app).post(`/api/v1/public/orders/${placed.id}/cancel`).set(bearer(await s.session(s.t2)));
    expect(res.status).toBe(404);
    expect((await runUnscoped(() => Order.findById(placed.id))).status).toBe('placed');
  });

  test('exactly one wins when the customer cancels while a waiter confirms', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    for (let i = 0; i < 5; i++) {
      const placed = (await s.post(token)).body.order;
      const [cancel, confirm] = await Promise.all([
        request(app).post(`/api/v1/public/orders/${placed.id}/cancel`).set(bearer(token)),
        runWithTenant(s.w.restaurant._id, () => Order.updateOne({ _id: placed.id, status: 'placed' }, { $set: { status: 'confirmed', confirmedAt: new Date() } })),
      ]);
      const final = (await runUnscoped(() => Order.findById(placed.id))).status;
      expect(final === 'cancelled' ? cancel.status === 200 && confirm.matchedCount === 0 : cancel.status === 409 && confirm.matchedCount === 1).toBe(true);
    }
  });
});

describe('rate limit', () => {
  test('the 11th order attempt from one IP for one table within 10 minutes is 429; another table is unaffected', async () => {
    process.env.TEST_RATE_LIMIT = '1';
    const s = await setup();
    const token = await s.session(s.table);
    const statuses = [];
    for (let i = 0; i < 11; i++) statuses.push((await s.post(token)).status);
    expect(statuses.slice(0, 10).every((c) => c === 201)).toBe(true);
    expect(statuses[10]).toBe(429);
    expect((await s.post(await s.session(s.t2))).status).toBe(201);
  });
});

describe('token forging', () => {
  test('a table token signed for table A but claiming restaurant B is rejected', async () => {
    const a = await setup();
    const b = await setup('beta');
    const forged = signTableToken({ restaurantId: b.w.restaurant._id, tableId: a.table.id, rot: 0 });
    expect((await a.post(forged)).status).toBe(401);
  });
});
