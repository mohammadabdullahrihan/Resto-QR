import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb } from './helpers.js';
import { seedWorld } from './apiWorld.js';
import { MenuItem } from '../src/models/MenuItem.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

// D95: an optional stock count per dish. It goes down when the waiter confirms an order, never below 0, and at 0 the dish is
// sold out; a restock puts it back. Guests never see the number.
const app = createApp();
let A;
let B;
let n = 0;

const stockOf = async (id) => (await runUnscoped(() => MenuItem.findById(id).lean())).stockQty;
const dish = async (w, over = {}) => (await w.call(w.owner.token, 'post', '/menu/items', { categoryId: w.ids.categoryId, nameBn: `dish ${++n}`, price: 10000, ...over })).body.item;
const place = (w, itemId, qty, token = w.openGuestToken) =>
  w.call(token, 'post', '/public/orders', { clientOrderId: crypto.randomUUID(), items: [{ menuItemId: itemId, qty }] });
const confirm = (w, orderId) => w.call(w.waiter.token, 'patch', `/orders/${orderId}/confirm`, {});
const patch = (w, id, body) => w.call(w.owner.token, 'patch', `/menu/items/${id}`, body);

beforeAll(async () => {
  await startDb();
  await clearDb();
  A = await seedWorld(app, 'alpha');
  B = await seedWorld(app, 'beta');
}, 180_000);
afterAll(stopDb);

describe('stockQty on the item', () => {
  test('is set on create, shown to staff, and cleared with null', async () => {
    const item = await dish(A, { stockQty: 5 });
    expect(item.stockQty).toBe(5);
    const cleared = await patch(A, item.id, { stockQty: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.item.stockQty).toBeNull();
    expect((await dish(A)).stockQty).toBeNull(); // not counted by default
  });

  test.each([['negative', -1], ['a fraction', 1.5], ['too many', 10_000], ['text', '5']])('refuses %s', async (_name, stockQty) => {
    const res = await A.call(A.owner.token, 'post', '/menu/items', { categoryId: A.ids.categoryId, nameBn: 'x', price: 100, stockQty });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('setting 0 sells the dish out; a restock puts it back; an explicit choice in the same request wins', async () => {
    const item = await dish(A, { stockQty: 3 });
    expect((await patch(A, item.id, { stockQty: 0 })).body.item).toMatchObject({ stockQty: 0, isAvailable: false });
    expect((await patch(A, item.id, { stockQty: 4 })).body.item).toMatchObject({ stockQty: 4, isAvailable: true });
    expect((await patch(A, item.id, { stockQty: 0 })).body.item.isAvailable).toBe(false);
    expect((await patch(A, item.id, { stockQty: 2, isAvailable: false })).body.item).toMatchObject({ stockQty: 2, isAvailable: false }); // the owner said "off"
  });

  test('guests never get the number, only sold out or not', async () => {
    const item = await dish(A, { stockQty: 7 });
    const entry = await request(app).get(`/api/v1/public/r/alpha/t/${A.ids.qrToken}`);
    expect(entry.status).toBe(200);
    expect(JSON.stringify(entry.body)).not.toContain('stockQty');
    const row = entry.body.menu.categories.flatMap((c) => c.items).find((i) => i.id === item.id);
    expect(row.isAvailable).toBe(true);
  });
});

describe('what an order does to the count', () => {
  test('confirming takes the quantities off a counted dish, and leaves an uncounted one alone', async () => {
    const counted = await dish(A, { stockQty: 10 });
    const free = await dish(A);
    const placed = await A.call(A.openGuestToken, 'post', '/public/orders', {
      clientOrderId: crypto.randomUUID(),
      items: [{ menuItemId: counted.id, qty: 2 }, { menuItemId: counted.id, qty: 1 }, { menuItemId: free.id, qty: 4 }],
    });
    expect(placed.status).toBe(201);
    expect(await stockOf(counted.id)).toBe(10); // placing costs nothing
    expect((await confirm(A, placed.body.order.id)).status).toBe(200);
    expect(await stockOf(counted.id)).toBe(7);
    expect(await stockOf(free.id)).toBeNull();
  });

  test('a second confirm is refused and takes nothing more', async () => {
    const item = await dish(A, { stockQty: 6 });
    const { order } = (await place(A, item.id, 2)).body;
    expect((await confirm(A, order.id)).status).toBe(200);
    expect((await confirm(A, order.id)).status).toBe(409);
    expect(await stockOf(item.id)).toBe(4);
  });

  test('it never goes below 0: asking for more than is left empties it and sells the dish out', async () => {
    const item = await dish(A, { stockQty: 2 });
    const { order } = (await place(A, item.id, 3)).body;
    expect((await confirm(A, order.id)).status).toBe(200);
    const after = await runUnscoped(() => MenuItem.findById(item.id).lean());
    expect(after).toMatchObject({ stockQty: 0, isAvailable: false });
    // and the next guest cannot add it
    const again = await place(A, item.id, 1);
    expect(again.status).toBeGreaterThanOrEqual(400);
    expect(again.status).toBeLessThan(500);
  });

  test('an order the waiter rejects before confirming costs nothing', async () => {
    const item = await dish(A, { stockQty: 5 });
    const { order } = (await place(A, item.id, 2)).body;
    const rejected = await A.call(A.waiter.token, 'patch', `/orders/${order.id}/reject`, { reasonCode: 'out_of_stock' });
    expect(rejected.status).toBe(200);
    expect(await stockOf(item.id)).toBe(5);
  });

  test('a manager cancelling a confirmed order puts the quantities back', async () => {
    const item = await dish(A, { stockQty: 5 });
    const { order } = (await place(A, item.id, 2)).body;
    await confirm(A, order.id);
    expect(await stockOf(item.id)).toBe(3);
    const cancelled = await A.call(A.manager.token, 'patch', `/orders/${order.id}/cancel`, { reasonCode: 'customer_request' });
    expect(cancelled.status).toBe(200);
    expect(await stockOf(item.id)).toBe(5);
  });

  test('two confirmations at the same moment never overdraw it', async () => {
    const item = await dish(A, { stockQty: 3 });
    const orders = await Promise.all([place(A, item.id, 2), place(A, item.id, 2), place(A, item.id, 2)]);
    await Promise.all(orders.map((o) => confirm(A, o.body.order.id)));
    expect(await stockOf(item.id)).toBe(0);
  });
});

describe('across restaurants', () => {
  test("one restaurant's orders never touch another's counts, and its owner cannot change them", async () => {
    const mine = await dish(A, { stockQty: 5 });
    const theirs = await dish(B, { stockQty: 5 });
    const { order } = (await place(A, mine.id, 2)).body;
    await confirm(A, order.id);
    expect(await stockOf(mine.id)).toBe(3);
    expect(await stockOf(theirs.id)).toBe(5);
    expect((await B.call(B.owner.token, 'patch', `/menu/items/${mine.id}`, { stockQty: 99 })).status).toBe(404);
    expect(await stockOf(mine.id)).toBe(3);
  });
});
