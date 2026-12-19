import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { TableSession } from '../src/models/TableSession.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const api = (t, method, path, body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);

async function setup(slug = 'alpha') {
  const w = await makeWorld(request, app, slug);
  const owner = w.owner.token;
  await api(owner, 'patch', '/restaurant', { vatPercent: 5, serviceChargePercent: 10 });
  const cat = (await api(owner, 'post', '/menu/categories', { nameBn: 'ভাত' })).body.category;
  const item = (await api(owner, 'post', '/menu/items', { categoryId: cat.id, nameBn: 'খিচুড়ি', price: 15000 })).body.item;
  const table = (await api(owner, 'post', '/tables', { label: '৫' })).body.table;
  const t2 = (await api(owner, 'post', '/tables', { label: '৬' })).body.table;
  const sessionToken = async (t) => (await request(app).get(`/api/v1/public/r/${slug}/t/${t.qrToken}`)).body.sessionToken;
  const place = async (t, qty = 1) => {
    const token = await sessionToken(t);
    const res = await request(app).post('/api/v1/public/orders').set(bearer(token)).send({ clientOrderId: crypto.randomUUID(), items: [{ menuItemId: item.id, qty }] });
    return res.body.order;
  };
  const confirm = (o) => api(w.waiter.token, 'patch', `/orders/${o.id}/confirm`, {});
  const advance = async (o, ...steps) => {
    for (const s of steps) await api(s === 'served' ? w.waiter.token : w.kitchen.token, 'patch', `/orders/${o.id}/status`, { status: s });
  };
  const sessions = async (t = w.cashier.token, q = '') => (await api(t, 'get', `/sessions${q}`)).body.items;
  const tok = { owner, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token };
  return { w, tok, table, t2, place, confirm, advance, sessions, sessionToken };
}

describe('GET /sessions', () => {
  test('lists open tables with order count and running total; unconfirmed orders are not counted', async () => {
    const s = await setup();
    expect(await s.sessions()).toEqual([]);
    const a = await s.place(s.table, 2); // 30000 + 5% + 10% = 34500
    const b = await s.place(s.table, 1); // 17250
    await s.place(s.t2, 1);
    await s.confirm(a);
    await s.confirm(b);

    const rows = await s.sessions();
    expect(rows).toHaveLength(2);
    const five = rows.find((r) => r.tableLabel === '৫');
    expect(five).toMatchObject({ status: 'open', orderCount: 2, runningTotal: 34500 + 17250 });
    expect(rows.find((r) => r.tableLabel === '৬')).toMatchObject({ orderCount: 0, runningTotal: 0 }); // still `placed`
    expect(rows[0].tableLabel).toBe('৫'); // oldest first
  });

  test('filters by status and never shows closed sessions', async () => {
    const s = await setup();
    const o = await s.place(s.table);
    await s.confirm(o);
    await s.place(s.t2);
    const first = (await s.sessions())[0];
    await api(s.tok.cashier, 'post', `/sessions/${first.id}/bill`);
    expect(await s.sessions(s.tok.cashier, '?status=billing')).toHaveLength(1);
    expect(await s.sessions(s.tok.cashier, '?status=open')).toHaveLength(1);
    await runUnscoped(() => TableSession.updateOne({ _id: first.id }, { $set: { status: 'closed' } }, { unscoped: true }));
    // updateOne bypasses the validate hook, so flip isOpen too
    await runUnscoped(() => TableSession.updateOne({ _id: first.id }, { $set: { isOpen: false } }, { unscoped: true }));
    expect((await s.sessions()).map((r) => r.id)).not.toContain(first.id);
    expect((await api(s.tok.cashier, 'get', '/sessions?status=closed')).status).toBe(400);
  });
});

describe('bill totals', () => {
  test('equal the sum of the accepted orders; placed, cancelled and rejected orders are listed but not billed', async () => {
    const s = await setup();
    const a = await s.place(s.table, 2);
    const b = await s.place(s.table, 1);
    const c = await s.place(s.table, 1);
    const d = await s.place(s.table, 1); // never confirmed
    await s.confirm(a);
    await s.advance(a, 'preparing', 'ready', 'served');
    await s.confirm(b);
    await api(s.tok.waiter, 'patch', `/orders/${c.id}/reject`, { reasonCode: 'out_of_stock' });

    const sid = (await s.sessions())[0].id;
    const res = await api(s.tok.cashier, 'post', `/sessions/${sid}/bill`);
    expect(res.status).toBe(200);
    const { bill, session } = res.body;
    expect(session).toMatchObject({ id: sid, status: 'billing', tableLabel: '৫', closedAt: null });
    expect(bill).toMatchObject({ subtotal: 45000, vat: 2250, serviceCharge: 4500, discount: 0, total: 51750, paid: 0, unservedCount: 1 });
    const billed = bill.orders.filter((o) => o.billable);
    expect(billed.map((o) => o.id).sort()).toEqual([a.id, b.id].sort());
    expect(billed.reduce((n, o) => n + o.total, 0)).toBe(bill.total);
    expect(bill.orders).toHaveLength(4);
    expect(bill.orders.find((o) => o.id === c.id)).toMatchObject({ billable: false, status: 'rejected' });
    expect(bill.orders.find((o) => o.id === d.id)).toMatchObject({ billable: false, status: 'placed' });
  });

  test('GET /sessions/:id shows the same bill without changing the status', async () => {
    const s = await setup();
    await s.confirm(await s.place(s.table));
    const sid = (await s.sessions())[0].id;
    const got = await api(s.tok.waiter, 'get', `/sessions/${sid}`);
    expect(got.status).toBe(200);
    expect(got.body.session.status).toBe('open');
    expect(got.body.bill.total).toBe(17250);
  });

  test('opening the bill twice is harmless and recomputes', async () => {
    const s = await setup();
    await s.confirm(await s.place(s.table));
    const sid = (await s.sessions())[0].id;
    const first = await api(s.tok.cashier, 'post', `/sessions/${sid}/bill`);
    const second = await api(s.tok.cashier, 'post', `/sessions/${sid}/bill`);
    expect(second.status).toBe(200);
    expect(second.body.bill.total).toBe(first.body.bill.total);
    expect(second.body.session.status).toBe('billing');
  });

  test('a new order returns the session to open, and the next bill includes it', async () => {
    const s = await setup();
    await s.confirm(await s.place(s.table));
    const sid = (await s.sessions())[0].id;
    await api(s.tok.cashier, 'post', `/sessions/${sid}/bill`);
    expect((await api(s.tok.cashier, 'get', `/sessions/${sid}`)).body.session.status).toBe('billing');

    const late = await s.place(s.table);
    expect((await api(s.tok.cashier, 'get', `/sessions/${sid}`)).body.session.status).toBe('open');
    await s.confirm(late);
    const again = await api(s.tok.cashier, 'post', `/sessions/${sid}/bill`);
    expect(again.body.bill.total).toBe(17250 * 2);
    expect(again.body.session.status).toBe('billing');
  });

  test('a session with nothing accepted yet cannot be billed', async () => {
    const s = await setup();
    await s.place(s.table); // still `placed`
    const sid = (await s.sessions())[0].id;
    const res = await api(s.tok.cashier, 'post', `/sessions/${sid}/bill`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOTHING_TO_BILL');
    expect((await api(s.tok.cashier, 'get', `/sessions/${sid}`)).body.session.status).toBe('open');
  });

  test('a closed session can be read but not billed', async () => {
    const s = await setup();
    await s.confirm(await s.place(s.table));
    const sid = (await s.sessions())[0].id;
    await runUnscoped(() => TableSession.updateOne({ _id: sid }, { $set: { status: 'closed', isOpen: false, closedAt: new Date() } }, { unscoped: true }));
    const res = await api(s.tok.cashier, 'post', `/sessions/${sid}/bill`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SESSION_CLOSED');
    const got = await api(s.tok.cashier, 'get', `/sessions/${sid}`);
    expect(got.status).toBe(200);
    expect(got.body.session.status).toBe('closed');
  });
});

describe('access control', () => {
  test('roles: kitchen cannot see sessions; a waiter can look but not bill; unauthenticated and customer tokens are refused', async () => {
    const s = await setup();
    await s.confirm(await s.place(s.table));
    const sid = (await s.sessions())[0].id;
    expect((await api(s.tok.kitchen, 'get', '/sessions')).status).toBe(403);
    expect((await api(s.tok.kitchen, 'get', `/sessions/${sid}`)).status).toBe(403);
    expect((await api(s.tok.waiter, 'get', '/sessions')).status).toBe(200);
    expect((await api(s.tok.waiter, 'post', `/sessions/${sid}/bill`)).status).toBe(403);
    for (const t of [s.tok.owner, s.tok.manager, s.tok.cashier]) expect((await api(t, 'post', `/sessions/${sid}/bill`)).status).toBe(200);
    expect((await request(app).get('/api/v1/sessions')).status).toBe(401);
    const customer = await s.sessionToken(s.table);
    expect((await api(customer, 'get', '/sessions')).status).toBe(401);
  });

  test('another restaurant\'s session is a 404, and a bad id is a 404 too', async () => {
    const a = await setup();
    const b = await setup('beta');
    await a.confirm(await a.place(a.table));
    const sid = (await a.sessions())[0].id;
    expect((await api(b.tok.cashier, 'get', `/sessions/${sid}`)).status).toBe(404);
    expect((await api(b.tok.cashier, 'post', `/sessions/${sid}/bill`)).status).toBe(404);
    expect(await b.sessions()).toEqual([]);
    expect((await api(a.tok.cashier, 'get', '/sessions/not-an-id')).status).toBe(404);
    expect((await api(a.tok.cashier, 'get', `/sessions/${'a'.repeat(24)}`)).status).toBe(404);
    expect((await api(a.tok.cashier, 'get', `/sessions/${sid}`)).status).toBe(200); // unchanged for the owner of the data
  });

  test('responses expose no tenant id or internal fields', async () => {
    const s = await setup();
    await s.confirm(await s.place(s.table));
    const sid = (await s.sessions())[0].id;
    const list = JSON.stringify((await api(s.tok.cashier, 'get', '/sessions')).body);
    const bill = JSON.stringify((await api(s.tok.cashier, 'post', `/sessions/${sid}/bill`)).body);
    for (const body of [list, bill]) expect(body).not.toMatch(/restaurantId|__v|isOpen|orderIds/);
  });
});
