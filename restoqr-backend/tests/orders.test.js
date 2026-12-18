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
import { AuditLog } from '../src/models/AuditLog.js';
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

const uuid = () => crypto.randomUUID();
const api = (t, method, path, body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);
const audits = (action) => runUnscoped(() => AuditLog.find({ action }).sort({ createdAt: 1 }));
const ROLES = ['owner', 'manager', 'cashier', 'waiter', 'kitchen'];

async function setup(slug = 'alpha') {
  const w = await makeWorld(request, app, slug);
  const cat = (await api(w.owner.token, 'post', '/menu/categories', { nameBn: 'ভাত' })).body.category;
  const mk = async (body) => (await api(w.owner.token, 'post', '/menu/items', { categoryId: cat.id, price: 10000, ...body })).body.item;
  const khichuri = await mk({ nameBn: 'খিচুড়ি', price: 15000, variants: [{ name: 'বড়', priceDelta: 5000 }] });
  const dal = await mk({ nameBn: 'ডাল', price: 3000 });
  const table = (await api(w.owner.token, 'post', '/tables', { label: '৫' })).body.table;
  const t2 = (await api(w.owner.token, 'post', '/tables', { label: '৬' })).body.table;
  const tok = { owner: w.owner.token, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token };
  const run = (fn) => runWithTenant(w.restaurant._id, fn);
  // A customer (QR) order waiting for a waiter.
  const placed = async (over = {}) =>
    (await run(() => createOrder({ source: 'qr', tableId: table.id, clientOrderId: uuid(), items: [{ menuItemId: khichuri.id, qty: 2 }], ...over }))).order;
  // Put an order into any status, bypassing the API (test fixture only).
  const force = (id, status, extra = {}) => mongoose.connection.collection('orders').updateOne({ _id: new mongoose.Types.ObjectId(String(id)) }, { $set: { status, ...extra } });
  return { w, cat, khichuri, dal, table, t2, tok, run, placed, force };
}

describe('POST /orders (waiter takes an order)', () => {
  test('creates a confirmed order, priced by the server and confirmed by that waiter; replay → 200', async () => {
    const s = await setup();
    const id = uuid();
    const body = { clientOrderId: id, tableId: s.table.id, items: [{ menuItemId: s.khichuri.id, qty: 1 }, { menuItemId: s.dal.id, qty: 2, note: 'কম ঝাল' }] };
    const res = await api(s.tok.waiter, 'post', '/orders', body);
    expect(res.status).toBe(201);
    expect(res.body.order).toMatchObject({ status: 'confirmed', source: 'waiter', orderNo: 1, subtotal: 21000, total: 21000, confirmedAt: expect.any(String) });
    const again = await api(s.tok.waiter, 'post', '/orders', body);
    expect(again.status).toBe(200);
    expect(again.body.order.id).toBe(res.body.order.id);
    expect(String((await runUnscoped(() => Order.findById(res.body.order.id))).confirmedBy)).toBe(s.w.waiter.id);
  });

  test('manager and owner may too; cashier and kitchen may not (403)', async () => {
    const s = await setup();
    const post = (t) => api(t, 'post', '/orders', { clientOrderId: uuid(), tableId: s.table.id, items: [{ menuItemId: s.dal.id, qty: 1 }] });
    expect((await post(s.tok.manager)).status).toBe(201);
    expect((await post(s.tok.owner)).status).toBe(201);
    expect((await post(s.tok.cashier)).status).toBe(403);
    expect((await post(s.tok.kitchen)).status).toBe(403);
    expect((await request(app).post('/api/v1/orders').send({})).status).toBe(401);
  });

  test('foreign table or item → 404; prices/status in the body → 400', async () => {
    const s = await setup();
    const b = await setup('beta');
    const base = { clientOrderId: uuid(), tableId: s.table.id, items: [{ menuItemId: s.dal.id, qty: 1 }] };
    expect((await api(s.tok.waiter, 'post', '/orders', { ...base, tableId: b.table.id })).status).toBe(404);
    expect((await api(s.tok.waiter, 'post', '/orders', { ...base, clientOrderId: uuid(), items: [{ menuItemId: b.dal.id, qty: 1 }] })).status).toBe(404);
    expect((await api(s.tok.waiter, 'post', '/orders', { ...base, clientOrderId: uuid(), status: 'paid' })).status).toBe(400);
    expect((await api(s.tok.waiter, 'post', '/orders', { ...base, clientOrderId: uuid(), total: 1 })).status).toBe(400);
  });
});

describe('GET /orders', () => {
  test('every staff role can read; kitchen sees only confirmed/preparing/ready and no money', async () => {
    const s = await setup();
    const a = await s.placed();
    const b = await s.placed();
    await s.force(b._id, 'confirmed');
    const mine = async (t, q = '') => (await api(t, 'get', `/orders${q}`)).body.items;
    for (const r of ['owner', 'manager', 'cashier', 'waiter']) expect(await mine(s.tok[r])).toHaveLength(2);

    const kitchen = await mine(s.tok.kitchen);
    expect(kitchen.map((o) => o.id)).toEqual([String(b._id)]);
    expect(JSON.stringify(kitchen)).not.toMatch(/price|total|vat|subtotal|serviceCharge|clientOrderId|sessionId/i);
    expect(kitchen[0].items[0]).toMatchObject({ name: 'খিচুড়ি', qty: 2, status: 'pending' });
    expect((await api(s.tok.kitchen, 'get', '/orders?status=placed')).status).toBe(403);
    expect((await api(s.tok.kitchen, 'get', `/orders/${a._id}`)).status).toBe(404); // not confirmed yet
    expect((await api(s.tok.kitchen, 'get', `/orders/${b._id}`)).status).toBe(200);
    expect((await request(app).get('/api/v1/orders')).status).toBe(401);
  });

  test('filters by status (comma list), table and since; work queues are oldest-first, history newest-first', async () => {
    const s = await setup();
    const a = await s.placed();
    const b = await s.placed({ tableId: s.t2.id });
    const c = await s.placed();
    await s.force(c._id, 'confirmed');
    const ids = async (q) => (await api(s.tok.manager, 'get', `/orders${q}`)).body.items.map((o) => o.id);
    expect(await ids('?status=placed')).toEqual([String(a._id), String(b._id)]);
    expect(await ids('?status=placed,confirmed')).toEqual([String(a._id), String(b._id), String(c._id)]);
    expect(await ids(`?tableId=${s.t2.id}`)).toEqual([String(b._id)]);
    expect(await ids('')).toEqual([String(c._id), String(b._id), String(a._id)]);
    expect(await ids(`?since=${new Date(Date.now() + 60_000).toISOString()}`)).toEqual([]);
    expect(await ids(`?since=${new Date(Date.now() - 60_000).toISOString()}`)).toHaveLength(3);
  });

  test('cursor pagination walks the whole queue exactly once', async () => {
    const s = await setup();
    const made = [];
    for (let i = 0; i < 5; i++) made.push(String((await s.placed())._id));
    const seen = [];
    let cursor = '';
    for (let page = 0; page < 5; page++) {
      const res = await api(s.tok.waiter, 'get', `/orders?status=placed&limit=2${cursor}`);
      seen.push(...res.body.items.map((o) => o.id));
      if (!res.body.nextCursor) break;
      cursor = `&cursor=${res.body.nextCursor}`;
    }
    expect(seen).toEqual(made);
  });

  test.each([['status=teleported'], ['limit=0'], ['limit=201'], ['tableId=nope'], ['since=yesterday'], ['cursor=zz']])('bad query %s → 400', async (q) => {
    const s = await setup();
    expect((await api(s.tok.manager, 'get', `/orders?${q}`)).status).toBe(400);
  });

  test('staff view carries the snapshot money and nothing internal-of-another-tenant', async () => {
    const s = await setup();
    const o = await s.placed();
    const res = (await api(s.tok.cashier, 'get', `/orders/${o._id}`)).body.order;
    expect(res).toMatchObject({ orderNo: 1, source: 'qr', status: 'placed', subtotal: 30000, total: 30000 });
    expect(JSON.stringify(res)).not.toMatch(/restaurantId|__v|"_id"/);
  });
});

describe('PATCH /orders/:id/confirm', () => {
  test('placed → confirmed by a waiter; kitchen and table are told; the inbox of other waiters is updated', async () => {
    const s = await setup();
    const o = await s.placed();
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const res = await api(s.tok.waiter, 'patch', `/orders/${o._id}/confirm`, {});
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'confirmed', confirmedAt: expect.any(String) });
    expect(String((await runUnscoped(() => Order.findById(o._id))).confirmedBy)).toBe(s.w.waiter.id);
    const sent = spy.mock.calls.map(([p, opts]) => `${p.data[0]}@${[...opts.rooms][0].split(':').slice(2).join(':')}`);
    expect(sent).toEqual(expect.arrayContaining(['order:confirmed@kitchen', `order:confirmed@table:${s.table.id}`, 'order:status@waiters']));
    expect(await audits('order.edit')).toHaveLength(0); // no edit, no edit audit
  });

  test('editing lines: unchanged lines keep their original price, new lines use the menu, audit has before/after', async () => {
    const s = await setup();
    const o = await s.placed({ items: [{ menuItemId: s.khichuri.id, qty: 2 }] });
    await api(s.tok.owner, 'patch', `/menu/items/${s.khichuri.id}`, { price: 99000 }); // menu moves after the customer ordered
    const res = await api(s.tok.waiter, 'patch', `/orders/${o._id}/confirm`, {
      items: [{ menuItemId: s.khichuri.id, qty: 3 }, { menuItemId: s.dal.id, qty: 1, note: 'আলাদা' }],
    });
    expect(res.status).toBe(200);
    const items = res.body.order.items;
    expect(items.map((i) => [i.name, i.unitPrice, i.qty, i.lineTotal])).toEqual([['খিচুড়ি', 15000, 3, 45000], ['ডাল', 3000, 1, 3000]]); // old 15000 kept
    expect(res.body.order).toMatchObject({ subtotal: 48000, total: 48000, status: 'confirmed' });
    expect(items.every((i) => i.status === 'pending' && /^[a-f0-9]{24}$/.test(i.id))).toBe(true);

    const [row] = await audits('order.edit');
    expect(row.before).toMatchObject({ subtotal: 30000, items: [{ name: 'খিচুড়ি', qty: 2, unitPrice: 15000 }] });
    expect(row.after).toMatchObject({ subtotal: 48000, items: [{ qty: 3 }, { name: 'ডাল', qty: 1 }] });
  });

  test('a variant line is matched by its variant, a sold-out NEW line is refused, a sold-out EXISTING line is not', async () => {
    const s = await setup();
    const big = s.khichuri.variants[0].id;
    const o = await s.placed({ items: [{ menuItemId: s.khichuri.id, variantId: big, qty: 1 }] });
    await api(s.tok.owner, 'patch', `/menu/items/${s.khichuri.id}/availability`, { isAvailable: false });
    await api(s.tok.owner, 'patch', `/menu/items/${s.dal.id}/availability`, { isAvailable: false });

    const bad = await api(s.tok.waiter, 'patch', `/orders/${o._id}/confirm`, { items: [{ menuItemId: s.khichuri.id, variantId: big, qty: 1 }, { menuItemId: s.dal.id, qty: 1 }] });
    expect(bad.status).toBe(409);
    expect(bad.body.error).toMatchObject({ code: 'ITEM_UNAVAILABLE', details: { itemIds: [s.dal.id] } });
    expect((await runUnscoped(() => Order.findById(o._id))).status).toBe('placed'); // nothing changed

    const ok = await api(s.tok.waiter, 'patch', `/orders/${o._id}/confirm`, { items: [{ menuItemId: s.khichuri.id, variantId: big, qty: 4 }] });
    expect(ok.status).toBe(200);
    expect(ok.body.order.items[0]).toMatchObject({ variant: { name: 'বড়', priceDelta: 5000 }, unitPrice: 20000, qty: 4 });
  });

  test('edit validation: empty list, unknown item/variant, foreign item, price fields', async () => {
    const s = await setup();
    const b = await setup('beta');
    const o = await s.placed();
    const confirm = (items) => api(s.tok.waiter, 'patch', `/orders/${o._id}/confirm`, { items });
    expect((await confirm([])).status).toBe(400);
    expect((await confirm([{ menuItemId: s.dal.id, qty: 1, unitPrice: 1 }])).status).toBe(400);
    expect((await confirm([{ menuItemId: b.dal.id, qty: 1 }])).status).toBe(404);
    expect((await confirm([{ menuItemId: s.dal.id, variantId: s.khichuri.variants[0].id, qty: 1 }])).status).toBe(400);
    expect((await api(s.tok.waiter, 'patch', `/orders/${o._id}/confirm`, { total: 1 })).status).toBe(400);
  });

  test('only a placed order can be confirmed; not twice; cashier/kitchen cannot', async () => {
    const s = await setup();
    const o = await s.placed();
    expect((await api(s.tok.cashier, 'patch', `/orders/${o._id}/confirm`, {})).status).toBe(403);
    expect((await api(s.tok.kitchen, 'patch', `/orders/${o._id}/confirm`, {})).status).toBe(403);
    expect((await api(s.tok.manager, 'patch', `/orders/${o._id}/confirm`, {})).status).toBe(200);
    const twice = await api(s.tok.waiter, 'patch', `/orders/${o._id}/confirm`, {});
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe('ORDER_STATE_INVALID');
  });
});

describe('PATCH /orders/:id/reject', () => {
  test('placed → rejected with a reason; the table is told; audited', async () => {
    const s = await setup();
    const o = await s.placed();
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const res = await api(s.tok.waiter, 'patch', `/orders/${o._id}/reject`, { reasonCode: 'out_of_stock', note: 'ডাল শেষ' });
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'rejected', rejectionReasonCode: 'out_of_stock', rejectionNote: 'ডাল শেষ' });
    const ev = spy.mock.calls.find(([p]) => p.data[0] === 'order:rejected');
    expect(ev[0].data[1]).toEqual({ id: String(o._id), reasonCode: 'out_of_stock', note: 'ডাল শেষ' });
    expect([...ev[1].rooms]).toEqual([`r:${s.w.restaurant._id}:table:${s.table.id}`]);
    expect(await audits('order.reject')).toHaveLength(1);
  });

  test.each([['no reason', {}], ['unknown reason', { reasonCode: 'bored' }], ['cancel reason used here', { reasonCode: 'customer_request' }], ['long note', { reasonCode: 'other', note: 'x'.repeat(201) }]])('validation: %s → 400', async (_n, body) => {
    const s = await setup();
    const o = await s.placed();
    expect((await api(s.tok.waiter, 'patch', `/orders/${o._id}/reject`, body)).status).toBe(400);
  });

  test('not once confirmed (409); cashier/kitchen cannot (403)', async () => {
    const s = await setup();
    const o = await s.placed();
    expect((await api(s.tok.cashier, 'patch', `/orders/${o._id}/reject`, { reasonCode: 'other' })).status).toBe(403);
    expect((await api(s.tok.kitchen, 'patch', `/orders/${o._id}/reject`, { reasonCode: 'other' })).status).toBe(403);
    await s.force(o._id, 'confirmed');
    expect((await api(s.tok.waiter, 'patch', `/orders/${o._id}/reject`, { reasonCode: 'other' })).status).toBe(409);
  });
});

describe('confirm vs reject vs customer-cancel: exactly one wins', () => {
  test('concurrent confirm and reject', async () => {
    const s = await setup();
    for (let i = 0; i < 8; i++) {
      const o = await s.placed();
      const [c, r] = await Promise.all([api(s.tok.waiter, 'patch', `/orders/${o._id}/confirm`, {}), api(s.tok.manager, 'patch', `/orders/${o._id}/reject`, { reasonCode: 'other' })]);
      expect([c.status, r.status].sort()).toEqual([200, 409]);
      const final = (await runUnscoped(() => Order.findById(o._id))).status;
      expect(final).toBe(c.status === 200 ? 'confirmed' : 'rejected');
    }
  });
});

// ---- the full transition matrix: (from status) × (requested step) × (role) ----------------------
describe('PATCH /orders/:id/status — every (from, to, role) cell', () => {
  const ALL = ['placed', 'confirmed', 'preparing', 'ready', 'served', 'paid', 'rejected', 'cancelled'];
  const STEPS = { preparing: { from: 'confirmed', roles: ['kitchen', 'manager', 'owner'] }, ready: { from: 'preparing', roles: ['kitchen', 'manager', 'owner'] }, served: { from: 'ready', roles: ['waiter', 'manager', 'owner'] } };
  // One test per target step; inside, every (from status × role) cell is checked on its own order.
  test.each(Object.keys(STEPS))('→ %s: every (from, role) cell', async (to) => {
    const rule = STEPS[to];
    const s = await setup();
    const problems = [];
    for (const from of ALL) {
      for (const role of ROLES) {
        const expected = !rule.roles.includes(role) ? 403 : from === rule.from ? 200 : 409;
        const o = await s.placed();
        if (from !== 'placed') await s.force(o._id, from);
        const res = await api(s.tok[role], 'patch', `/orders/${o._id}/status`, { status: to });
        const stored = (await runUnscoped(() => Order.findById(o._id))).status;
        const code = { 403: 'ROLE_FORBIDDEN', 409: 'ORDER_STATE_INVALID' }[expected];
        if (res.status !== expected || stored !== (expected === 200 ? to : from) || (code && res.body.error?.code !== code)) {
          problems.push(`${from} → ${to} as ${role}: expected ${expected}, got ${res.status} (stored ${stored})`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  test('unrequestable targets are a 400 for everyone: paid, confirmed, cancelled, junk', async () => {
    const s = await setup();
    const o = await s.placed();
    for (const status of ['paid', 'confirmed', 'placed', 'cancelled', 'rejected', 'teleported', undefined]) {
      expect((await api(s.tok.owner, 'patch', `/orders/${o._id}/status`, { status })).status).toBe(400);
    }
    expect((await api(s.tok.owner, 'patch', `/orders/${o._id}/status`, { status: 'preparing', total: 1 })).status).toBe(400);
  });

  test('a full lifecycle moves items along and stamps each time; kitchen response has no money', async () => {
    const s = await setup();
    const o = await s.placed();
    await api(s.tok.waiter, 'patch', `/orders/${o._id}/confirm`, {});
    const prep = await api(s.tok.kitchen, 'patch', `/orders/${o._id}/status`, { status: 'preparing' });
    expect(prep.body.order.items.every((i) => i.status === 'preparing')).toBe(true);
    expect(JSON.stringify(prep.body)).not.toMatch(/price|total/i);
    const ready = await api(s.tok.kitchen, 'patch', `/orders/${o._id}/status`, { status: 'ready' });
    expect(ready.body.order.items.every((i) => i.status === 'ready')).toBe(true);
    const served = await api(s.tok.waiter, 'patch', `/orders/${o._id}/status`, { status: 'served' });
    expect(served.body.order).toMatchObject({ status: 'served', servedAt: expect.any(String), preparingAt: expect.any(String), readyAt: expect.any(String) });
  });

  test('exactly one of two simultaneous identical steps wins', async () => {
    const s = await setup();
    for (let i = 0; i < 5; i++) {
      const o = await s.placed();
      await s.force(o._id, 'confirmed');
      const [a, b] = await Promise.all([api(s.tok.kitchen, 'patch', `/orders/${o._id}/status`, { status: 'preparing' }), api(s.tok.manager, 'patch', `/orders/${o._id}/status`, { status: 'preparing' })]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
    }
  });

  test('emits order:status to waiters, kitchen and the table', async () => {
    const s = await setup();
    const o = await s.placed();
    await s.force(o._id, 'confirmed');
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    await api(s.tok.kitchen, 'patch', `/orders/${o._id}/status`, { status: 'preparing' });
    const rooms = spy.mock.calls.filter(([p]) => p.data[0] === 'order:status').map(([, opts]) => [...opts.rooms][0].split(':').slice(2).join(':'));
    expect(rooms.sort()).toEqual(['kitchen', `table:${s.table.id}`, 'waiters'].sort());
  });
});

describe('PATCH /orders/:id/cancel', () => {
  const body = { reasonCode: 'kitchen_issue' };

  test('a waiter may cancel a placed order (no reason needed); audited; waiters told', async () => {
    const s = await setup();
    const o = await s.placed();
    const res = await api(s.tok.waiter, 'patch', `/orders/${o._id}/cancel`, {});
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'cancelled', cancelledAt: expect.any(String) });
    expect(String((await runUnscoped(() => Order.findById(o._id))).cancelledBy)).toBe(s.w.waiter.id);
    expect(await audits('order.cancel')).toHaveLength(1);
  });

  test('confirmed/preparing: manager or owner only, reason required, audited with before/after', async () => {
    const s = await setup();
    for (const from of ['confirmed', 'preparing']) {
      const o = await s.placed();
      await s.force(o._id, from);
      expect((await api(s.tok.waiter, 'patch', `/orders/${o._id}/cancel`, body)).status).toBe(403);
      expect((await api(s.tok.cashier, 'patch', `/orders/${o._id}/cancel`, body)).status).toBe(403);
      expect((await api(s.tok.kitchen, 'patch', `/orders/${o._id}/cancel`, body)).status).toBe(403);
      const noReason = await api(s.tok.manager, 'patch', `/orders/${o._id}/cancel`, {});
      expect(noReason.status).toBe(400);
      expect(noReason.body.error.details[0].path).toBe('reasonCode');
      expect((await api(s.tok.manager, 'patch', `/orders/${o._id}/cancel`, { reasonCode: 'bored' })).status).toBe(400);
      expect((await api(s.tok.owner, 'patch', `/orders/${o._id}/cancel`, { ...body, note: 'চুলা নষ্ট' })).status).toBe(200);
    }
    const rows = await audits('order.cancel');
    expect(rows.map((r) => r.before.status)).toEqual(['confirmed', 'preparing']);
    expect(rows[0].after).toMatchObject({ status: 'cancelled', reasonCode: 'kitchen_issue', note: 'চুলা নষ্ট' });
  });

  test.each(['ready', 'served', 'paid', 'rejected', 'cancelled'])('an order that is %s cannot be cancelled (409)', async (from) => {
    const s = await setup();
    const o = await s.placed();
    await s.force(o._id, from);
    const res = await api(s.tok.owner, 'patch', `/orders/${o._id}/cancel`, body);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ORDER_STATE_INVALID');
  });

  test('the cancel reason must come from the cancel list; kitchen/cashier cannot call it at all', async () => {
    const s = await setup();
    const o = await s.placed();
    expect((await api(s.tok.manager, 'patch', `/orders/${o._id}/cancel`, { reasonCode: 'wrong_table' })).status).toBe(400); // that is a *rejection* code
    expect((await api(s.tok.kitchen, 'patch', `/orders/${o._id}/cancel`, {})).status).toBe(403);
    expect((await api(s.tok.cashier, 'patch', `/orders/${o._id}/cancel`, {})).status).toBe(403);
  });
});

describe('tenant isolation', () => {
  test('another restaurant\'s order is 404 for every endpoint and never listed', async () => {
    const a = await setup();
    const b = await setup('beta');
    const theirs = await b.placed();
    const id = String(theirs._id);
    expect((await api(a.tok.owner, 'get', '/orders')).body.items).toEqual([]);
    for (const [method, path, body] of [
      ['get', `/orders/${id}`],
      ['patch', `/orders/${id}/confirm`, {}],
      ['patch', `/orders/${id}/reject`, { reasonCode: 'other' }],
      ['patch', `/orders/${id}/status`, { status: 'preparing' }],
      ['patch', `/orders/${id}/cancel`, { reasonCode: 'other' }],
    ]) expect((await api(a.tok.owner, method, path, body)).status).toBe(404);
    expect((await api(a.tok.owner, 'get', '/orders/not-an-id')).status).toBe(404);
    expect((await runUnscoped(() => Order.findById(id))).status).toBe('placed');
  });
});
