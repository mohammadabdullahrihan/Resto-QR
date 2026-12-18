import http from 'node:http';
import crypto from 'node:crypto';
import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from '../src/config/mongoose.js';
import { createApp } from '../src/app.js';
import { createOrder } from '../src/modules/orders/createOrder.js';
import { initSockets, getIo } from '../src/sockets/index.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { Order } from '../src/models/Order.js';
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
afterEach(() => jest.restoreAllMocks());

const api = (t, method, path, body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);

async function setup(slug = 'alpha') {
  const w = await makeWorld(request, app, slug);
  const cat = (await api(w.owner.token, 'post', '/menu/categories', { nameBn: 'ভাত' })).body.category;
  const mk = async (nameBn, price) => (await api(w.owner.token, 'post', '/menu/items', { categoryId: cat.id, nameBn, price })).body.item;
  const a = await mk('খিচুড়ি', 15000);
  const b = await mk('ডাল', 3000);
  const c = await mk('ভর্তা', 5000);
  const table = (await api(w.owner.token, 'post', '/tables', { label: '৫' })).body.table;
  const run = (fn) => runWithTenant(w.restaurant._id, fn);
  // An order in the kitchen (waiter order → confirmed straight away) with three lines.
  const cooking = async () =>
    (await run(() => createOrder({ source: 'waiter', tableId: table.id, clientOrderId: crypto.randomUUID(), items: [{ menuItemId: a.id, qty: 1 }, { menuItemId: b.id, qty: 2 }, { menuItemId: c.id, qty: 1 }] }))).order;
  const placed = async () => (await run(() => createOrder({ source: 'qr', tableId: table.id, clientOrderId: crypto.randomUUID(), items: [{ menuItemId: a.id, qty: 1 }] }))).order;
  const force = (id, status) => mongoose.connection.collection('orders').updateOne({ _id: new mongoose.Types.ObjectId(String(id)) }, { $set: { status } });
  const item = (order, i) => String(order.items[i]._id);
  const status = async (order) => (await runUnscoped(() => Order.findById(order._id))).status;
  return { w, table, menu: { a, b, c }, run, cooking, placed, force, item, status, tok: { owner: w.owner.token, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token } };
}

describe('GET /kitchen/orders', () => {
  test('lists confirmed/preparing/ready orders oldest first, with the table label and without any money', async () => {
    const s = await setup();
    const o1 = await s.cooking();
    const o2 = await s.cooking();
    const o3 = await s.cooking();
    await s.force(o2._id, 'preparing');
    await s.force(o3._id, 'ready');
    await s.placed(); // not confirmed: must not show
    const served = await s.cooking();
    await s.force(served._id, 'served'); // done: must not show
    const res = await api(s.tok.kitchen, 'get', '/kitchen/orders');
    expect(res.status).toBe(200);
    expect(res.body.items.map((o) => o.id)).toEqual([String(o1._id), String(o2._id), String(o3._id)]);
    expect(res.body.items[0]).toMatchObject({ tableLabel: '৫', status: 'confirmed', orderNo: 1 });
    expect(res.body.items[0].items.map((i) => [i.name, i.qty, i.status])).toEqual([['খিচুড়ি', 1, 'pending'], ['ডাল', 2, 'pending'], ['ভর্তা', 1, 'pending']]);
    expect(JSON.stringify(res.body)).not.toMatch(/price|total|vat|subtotal|serviceCharge|clientOrderId|sessionId|restaurantId/i);
  });

  test('status filter and cursor paging; the kitchen can never ask for placed orders', async () => {
    const s = await setup();
    const made = [];
    for (let i = 0; i < 3; i++) made.push(String((await s.cooking())._id));
    await s.force(made[1], 'preparing');
    const only = await api(s.tok.kitchen, 'get', '/kitchen/orders?status=preparing');
    expect(only.body.items.map((o) => o.id)).toEqual([made[1]]);
    const p1 = await api(s.tok.kitchen, 'get', '/kitchen/orders?limit=2');
    const p2 = await api(s.tok.kitchen, 'get', `/kitchen/orders?limit=2&cursor=${p1.body.nextCursor}`);
    expect([...p1.body.items, ...p2.body.items].map((o) => o.id)).toEqual(made);
    expect(p2.body.nextCursor).toBeNull();
    for (const q of ['status=placed', 'status=served', 'status=paid', 'limit=0', 'cursor=zz']) expect((await api(s.tok.kitchen, 'get', `/kitchen/orders?${q}`)).status).toBe(400);
  });

  test('kitchen, manager and owner only; cashier and waiter 403; anonymous 401', async () => {
    const s = await setup();
    for (const r of ['kitchen', 'manager', 'owner']) expect((await api(s.tok[r], 'get', '/kitchen/orders')).status).toBe(200);
    for (const r of ['cashier', 'waiter']) expect((await api(s.tok[r], 'get', '/kitchen/orders')).status).toBe(403);
    expect((await request(app).get('/api/v1/kitchen/orders')).status).toBe(401);
  });

  test('never shows another restaurant\'s orders', async () => {
    const a = await setup();
    const b = await setup('beta');
    await b.cooking();
    expect((await api(a.tok.kitchen, 'get', '/kitchen/orders')).body.items).toEqual([]);
  });
});

describe('PATCH /kitchen/orders/:id/items/:itemId', () => {
  test('the first line to start moves a confirmed order to preparing; the last line to finish makes it ready', async () => {
    const s = await setup();
    const o = await s.cooking();
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const patch = (i, status) => api(s.tok.kitchen, 'patch', `/kitchen/orders/${o._id}/items/${s.item(o, i)}`, { status });

    const first = await patch(0, 'preparing');
    expect(first.status).toBe(200);
    expect(first.body.order.status).toBe('preparing');
    expect(first.body.order.items.map((i) => i.status)).toEqual(['preparing', 'pending', 'pending']);
    expect((await runUnscoped(() => Order.findById(o._id))).preparingAt).toBeInstanceOf(Date);

    expect((await patch(0, 'ready')).body.order.status).toBe('preparing'); // others still pending
    expect((await patch(1, 'ready')).body.order.status).toBe('preparing');
    const last = await patch(2, 'ready'); // pending → ready directly
    expect(last.body.order).toMatchObject({ status: 'ready' });
    expect(last.body.order.items.every((i) => i.status === 'ready')).toBe(true);
    expect((await runUnscoped(() => Order.findById(o._id))).readyAt).toBeInstanceOf(Date);

    const events = spy.mock.calls.filter(([p]) => p.data[0] === 'order:status').map(([p]) => p.data[1].status);
    expect(events.filter((x) => x === 'preparing')).toHaveLength(3); // waiters, kitchen, table
    expect(events.filter((x) => x === 'ready')).toHaveLength(3);
  });

  test('a single-line order goes confirmed → ready in one tap', async () => {
    const s = await setup();
    const { order } = await s.run(() => createOrder({ source: 'waiter', tableId: s.table.id, clientOrderId: crypto.randomUUID(), items: [{ menuItemId: s.menu.a.id, qty: 1 }] }));
    const res = await api(s.tok.kitchen, 'patch', `/kitchen/orders/${order._id}/items/${s.item(order, 0)}`, { status: 'ready' });
    expect(res.body.order.status).toBe('ready');
    expect((await runUnscoped(() => Order.findById(order._id))).preparingAt).toBeInstanceOf(Date); // it passed through preparing
  });

  test('repeating a tap is harmless; going backwards is 409', async () => {
    const s = await setup();
    const o = await s.cooking();
    const patch = (status) => api(s.tok.manager, 'patch', `/kitchen/orders/${o._id}/items/${s.item(o, 0)}`, { status });
    expect((await patch('ready')).status).toBe(200);
    const again = await patch('ready');
    expect(again.status).toBe(200);
    const back = await patch('preparing');
    expect(back.status).toBe(409);
    expect(back.body.error.code).toBe('ORDER_STATE_INVALID');
    expect((await runUnscoped(() => Order.findById(o._id))).items[0].status).toBe('ready');
  });

  test('only confirmed/preparing orders can be worked on: placed, ready, served, cancelled → 409', async () => {
    const s = await setup();
    for (const st of ['placed', 'ready', 'served', 'paid', 'cancelled', 'rejected']) {
      const o = await s.cooking();
      await s.force(o._id, st);
      const res = await api(s.tok.kitchen, 'patch', `/kitchen/orders/${o._id}/items/${s.item(o, 0)}`, { status: 'preparing' });
      expect([st, res.status]).toEqual([st, 409]);
    }
  });

  test('unknown order/line → 404; bad body → 400; waiter/cashier → 403', async () => {
    const s = await setup();
    const o = await s.cooking();
    const path = `/kitchen/orders/${o._id}/items/${s.item(o, 0)}`;
    expect((await api(s.tok.kitchen, 'patch', `/kitchen/orders/${o._id}/items/64b7f0c2a1b2c3d4e5f60718`, { status: 'ready' })).status).toBe(404);
    expect((await api(s.tok.kitchen, 'patch', `/kitchen/orders/64b7f0c2a1b2c3d4e5f60718/items/${s.item(o, 0)}`, { status: 'ready' })).status).toBe(404);
    expect((await api(s.tok.kitchen, 'patch', '/kitchen/orders/x/items/y', { status: 'ready' })).status).toBe(404);
    for (const status of ['pending', 'served', 'paid', undefined]) expect((await api(s.tok.kitchen, 'patch', path, { status })).status).toBe(400);
    expect((await api(s.tok.kitchen, 'patch', path, { status: 'ready', price: 1 })).status).toBe(400);
    for (const r of ['waiter', 'cashier']) expect((await api(s.tok[r], 'patch', path, { status: 'ready' })).status).toBe(403);
    expect((await request(app).patch(`/api/v1${path}`).send({ status: 'ready' })).status).toBe(401);
  });

  test('two cooks finishing the last two lines at the same moment: the order becomes ready exactly once', async () => {
    const s = await setup();
    for (let round = 0; round < 5; round++) {
      const o = await s.cooking();
      await api(s.tok.kitchen, 'patch', `/kitchen/orders/${o._id}/items/${s.item(o, 0)}`, { status: 'ready' });
      const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
      const [x, y] = await Promise.all([
        api(s.tok.kitchen, 'patch', `/kitchen/orders/${o._id}/items/${s.item(o, 1)}`, { status: 'ready' }),
        api(s.tok.manager, 'patch', `/kitchen/orders/${o._id}/items/${s.item(o, 2)}`, { status: 'ready' }),
      ]);
      expect([x.status, y.status]).toEqual([200, 200]);
      const stored = await runUnscoped(() => Order.findById(o._id));
      expect(stored.status).toBe('ready');
      expect(stored.items.every((i) => i.status === 'ready')).toBe(true);
      const readyEvents = spy.mock.calls.filter(([p]) => p.data[0] === 'order:status' && p.data[1].status === 'ready');
      expect(readyEvents).toHaveLength(3); // once per room (waiters, kitchen, table), not twice
      spy.mockRestore();
    }
  });

  test('another restaurant\'s order is 404', async () => {
    const a = await setup();
    const b = await setup('beta');
    const theirs = await b.cooking();
    expect((await api(a.tok.kitchen, 'patch', `/kitchen/orders/${theirs._id}/items/${b.item(theirs, 0)}`, { status: 'ready' })).status).toBe(404);
    expect((await runUnscoped(() => Order.findById(theirs._id))).items[0].status).toBe('pending');
  });
});
