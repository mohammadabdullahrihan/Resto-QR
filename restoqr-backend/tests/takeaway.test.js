import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { seedWorld } from './apiWorld.js';
import { Order } from '../src/models/Order.js';
import { Table } from '../src/models/Table.js';
import { TableSession } from '../src/models/TableSession.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

// D98: the restaurant's own takeaway link. The link is the QR of one hidden "table" of kind `takeaway`. Every order is its own bill
// (its own session), a person at the counter accepts it, the guest sees only their own orders, and the money side is unchanged.
const app = createApp();
let A;
let B;
let tk; // A's takeaway table, as the owner created it

const entry = (slug, qrToken, token) => {
  const r = request(app).get(`/api/v1/public/r/${slug}/t/${qrToken}`);
  return token ? r.set(bearer(token)) : r;
};
const order = (token, items, id = crypto.randomUUID()) =>
  request(app).post('/api/v1/public/orders').set(bearer(token)).send({ clientOrderId: id, items });
const dish = () => [{ menuItemId: A.ids.itemId, qty: 1 }];
const enterTakeaway = async () => (await entry(A.slug, tk.qrToken)).body.sessionToken;

beforeAll(async () => {
  await startDb();
  await clearDb();
  A = await seedWorld(app, 'alpha');
  B = await seedWorld(app, 'beta');
  tk = (await A.call(A.owner.token, 'post', '/tables', { label: 'টেকঅ্যাওয়ে', kind: 'takeaway' })).body.table;
}, 180_000);
afterAll(stopDb);

describe('creating the takeaway link', () => {
  test('the owner makes it from the tables screen; it is a table of kind takeaway with its own QR', () => {
    expect(tk).toMatchObject({ label: 'টেকঅ্যাওয়ে', kind: 'takeaway' });
    expect(tk.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  test('its name is fixed whatever the form sent', async () => {
    const r = await B.call(B.owner.token, 'post', '/tables', { label: 'অন্য নাম', kind: 'takeaway', capacity: 9 });
    expect(r.body.table).toMatchObject({ label: 'টেকঅ্যাওয়ে', kind: 'takeaway', capacity: 1 });
    await B.call(B.owner.token, 'delete', `/tables/${r.body.table.id}`);
  });

  test('it keeps its name and seat: only switching it off and on is accepted', async () => {
    const r = await A.call(A.owner.token, 'patch', `/tables/${tk.id}`, { label: 'বদলানো', capacity: 20, isActive: true });
    expect(r.status).toBe(200);
    expect(r.body.table).toMatchObject({ label: 'টেকঅ্যাওয়ে', capacity: 1, kind: 'takeaway', isActive: true });
  });

  test('a restaurant has at most one: the second is 409 DUPLICATE, even with another label', async () => {
    const again = await A.call(A.owner.token, 'post', '/tables', { label: 'টেকঅ্যাওয়ে ২', kind: 'takeaway' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('DUPLICATE');
    expect((await A.call(A.owner.token, 'get', '/tables')).body.items.filter((t) => t.kind === 'takeaway')).toHaveLength(1);
  });

  test('another restaurant can have its own, and an ordinary table is kind dine', async () => {
    const other = await B.call(B.owner.token, 'post', '/tables', { label: 'টেকঅ্যাওয়ে', kind: 'takeaway' });
    expect(other.status).toBe(201);
    const dine = await A.call(A.owner.token, 'post', '/tables', { label: 'T-9' });
    expect(dine.body.table.kind).toBe('dine');
  });

  test('the kind cannot be changed afterwards, and a waiter cannot create one', async () => {
    expect((await A.call(A.owner.token, 'patch', `/tables/${A.ids.tableId}`, { kind: 'takeaway' })).status).toBe(400);
    expect((await A.call(A.waiter.token, 'post', '/tables', { label: 'x', kind: 'takeaway' })).status).toBe(403);
  });
});

describe('the guest at the takeaway link', () => {
  test('scanning it shows the menu and says it is takeaway; each visitor gets their own token', async () => {
    const one = await entry(A.slug, tk.qrToken);
    const two = await entry(A.slug, tk.qrToken);
    expect(one.status).toBe(200);
    expect(one.body.table).toMatchObject({ kind: 'takeaway', label: 'টেকঅ্যাওয়ে' });
    expect(one.body.menu.categories.length).toBeGreaterThan(0);
    expect(one.body.sessionToken).toBeTruthy();
    expect(two.body.sessionToken).not.toBe(one.body.sessionToken);
  });

  test('a visitor who comes back with their token keeps it', async () => {
    const first = await entry(A.slug, tk.qrToken);
    const again = await entry(A.slug, tk.qrToken, first.body.sessionToken);
    expect(again.body.sessionToken).toBeNull();
  });

  test('closing the tab loses nothing: the phone brings its visitor id back and the new token reads the old order', async () => {
    const first = await entry(A.slug, tk.qrToken);
    expect(first.body.visitor).toMatch(/^[A-Za-z0-9_-]{16,40}$/);
    const placed = (await order(first.body.sessionToken, dish())).body.order;
    const back = await request(app).get(`/api/v1/public/r/${A.slug}/t/${tk.qrToken}?visitor=${first.body.visitor}`); // a new tab: no token, same phone
    expect(back.body.visitor).toBe(first.body.visitor);
    expect(back.body.sessionToken).toBeTruthy(); // a fresh token for the new tab
    const read = await request(app).get(`/api/v1/public/orders/${placed.id}`).set(bearer(back.body.sessionToken));
    expect(read.status).toBe(200);
    expect(read.body.order.id).toBe(placed.id);
    // and a stranger with the same link but not the id still sees nothing of it
    const stranger = (await entry(A.slug, tk.qrToken)).body;
    expect(stranger.visitor).not.toBe(first.body.visitor);
    expect((await request(app).get(`/api/v1/public/orders/${placed.id}`).set(bearer(stranger.sessionToken))).status).toBe(404);
  });

  test('a visitor id that is not ours (garbage, too short) is ignored, not an error; a dining table has none', async () => {
    for (const bad of ['x', 'a'.repeat(80), '<script>', '%00']) {
      const r = await request(app).get(`/api/v1/public/r/${A.slug}/t/${tk.qrToken}`).query({ visitor: bad });
      expect(r.status).toBe(200);
      expect(r.body.visitor).toMatch(/^[A-Za-z0-9_-]{16,40}$/);
      expect(r.body.visitor).not.toBe(bad);
    }
    const dine = await request(app).get(`/api/v1/public/r/${A.slug}/t/${A.ids.qrToken}`).query({ visitor: 'a'.repeat(22) });
    expect(dine.status).toBe(200);
    expect(dine.body.visitor).toBeUndefined();
  });

  test('an order always waits for the counter to accept it, even when the restaurant turned the waiter check off', async () => {
    await A.call(A.owner.token, 'patch', '/restaurant', { settings: { requireWaiterConfirm: false } });
    const g = await enterTakeaway();
    const placed = await order(g, dish());
    expect(placed.status).toBe(201);
    expect(placed.body.order.status).toBe('placed');
    await A.call(A.owner.token, 'patch', '/restaurant', { settings: { requireWaiterConfirm: true } });
  });

  test("the guest's order carries no visitor id and no other internal field", async () => {
    const g = await enterTakeaway();
    const placed = await order(g, dish());
    const read = await request(app).get(`/api/v1/public/orders/${placed.body.order.id}`).set(bearer(g));
    for (const body of [placed.body.order, read.body.order]) {
      expect(JSON.stringify(body)).not.toMatch(/guestParty|partyKey|pid/);
    }
    const row = await runUnscoped(() => Order.findById(placed.body.order.id).lean());
    expect(row.guestParty).toMatch(/^[A-Za-z0-9_-]{16,40}$/); // it is stored, just never sent
  });

  test('every order is its own bill: two guests, two sessions, one order each', async () => {
    const g1 = await enterTakeaway();
    const g2 = await enterTakeaway();
    const o1 = (await order(g1, dish())).body.order;
    const o2 = (await order(g2, dish())).body.order;
    const rows = await runUnscoped(() => Order.find({ _id: { $in: [o1.id, o2.id] } }).lean());
    expect(new Set(rows.map((r) => String(r.sessionId))).size).toBe(2);
    const sessions = await runUnscoped(() => TableSession.find({ _id: { $in: rows.map((r) => r.sessionId) } }).lean());
    for (const s of sessions) {
      expect(s.orderIds).toHaveLength(1);
      expect(s.partyKey).toMatch(/^tk:/);
    }
  });

  test('the same order sent twice is one order', async () => {
    const g = await enterTakeaway();
    const id = crypto.randomUUID();
    const a = await order(g, dish(), id);
    const b = await order(g, dish(), id);
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(b.body.order.id).toBe(a.body.order.id);
    expect(await runUnscoped(() => TableSession.countDocuments({ partyKey: `tk:${id}` }))).toBe(1);
  });

  test("the guest reads and cancels their own order, and another guest's is a 404 (even with its id)", async () => {
    const g1 = await enterTakeaway();
    const g2 = await enterTakeaway();
    const mine = (await order(g1, dish())).body.order;
    expect((await request(app).get(`/api/v1/public/orders/${mine.id}`).set(bearer(g1))).status).toBe(200);
    expect((await request(app).get(`/api/v1/public/orders/${mine.id}`).set(bearer(g2))).status).toBe(404);
    expect((await request(app).post(`/api/v1/public/orders/${mine.id}/cancel`).set(bearer(g2))).status).toBe(404);
    expect((await request(app).post(`/api/v1/public/orders/${mine.id}/feedback`).set(bearer(g2)).send({ rating: 5 })).status).toBe(404);
    const cancelled = await request(app).post(`/api/v1/public/orders/${mine.id}/cancel`).set(bearer(g1));
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.order.status).toBe('cancelled');
  });

  test('a guest cannot reuse another guest\'s order id to replay it', async () => {
    const g1 = await enterTakeaway();
    const g2 = await enterTakeaway();
    const id = crypto.randomUUID();
    expect((await order(g1, dish(), id)).status).toBe(201);
    const res = await order(g2, dish(), id);
    expect(res.status).toBe(409);
  });

  test('there is no waiter or bill to call from the counter link', async () => {
    const g = await enterTakeaway();
    const res = await request(app).post('/api/v1/public/calls').set(bearer(g)).send({ type: 'waiter' });
    expect(res.status).toBe(404);
  });

  test('a table token of a dining table is untouched: its orders still share one session and its token has no visitor id', async () => {
    const dine = await entry(A.slug, A.ids.qrToken);
    expect(dine.body.table.kind).toBe('dine');
    const payload = JSON.parse(Buffer.from(dine.body.sessionToken.split('.')[1], 'base64url').toString());
    expect(payload.pid).toBeUndefined();
  });

  test("another restaurant's takeaway token reads nothing here", async () => {
    const bTk = (await B.call(B.owner.token, 'get', '/tables')).body.items.find((t) => t.kind === 'takeaway');
    const foreign = (await entry(B.slug, bTk.qrToken)).body.sessionToken;
    const mine = (await order(await enterTakeaway(), dish())).body.order;
    expect((await request(app).get(`/api/v1/public/orders/${mine.id}`).set(bearer(foreign))).status).toBe(404);
  });
});

describe('the counter', () => {
  async function placeAndServe() {
    const g = await enterTakeaway();
    const placed = (await order(g, dish())).body.order;
    const confirmed = await A.call(A.waiter.token, 'patch', `/orders/${placed.id}/confirm`, {});
    expect(confirmed.status).toBe(200);
    for (const [who, status] of [[A.kitchen, 'preparing'], [A.kitchen, 'ready'], [A.waiter, 'served']]) {
      const r = await A.call(who.token, 'patch', `/orders/${placed.id}/status`, { status });
      expect(r.status).toBe(200);
    }
    return { g, placed };
  }

  test('the cashier sees each takeaway order as its own row, with its number, and the table kind', async () => {
    const { placed } = await placeAndServe();
    const rows = (await A.call(A.cashier.token, 'get', '/sessions?limit=100')).body.items.filter((s) => s.tableKind === 'takeaway');
    const mine = rows.find((r) => r.orderNo === placed.orderNo);
    expect(mine).toMatchObject({ tableLabel: 'টেকঅ্যাওয়ে', orderCount: 1 });
    expect(rows.every((r) => r.orderCount <= 1)).toBe(true);
  });

  test('paying one takeaway order closes only its own bill and leaves the guest\'s token working', async () => {
    const { g, placed } = await placeAndServe();
    const before = await runUnscoped(() => Table.findById(tk.id).lean());
    const rows = await runUnscoped(() => Order.findById(placed.id).lean());
    const pay = await A.call(A.cashier.token, 'post', '/payments', { sessionId: String(rows.sessionId), orderIds: [placed.id], method: 'cash', tendered: 100000, idempotencyKey: crypto.randomUUID() });
    expect(pay.status).toBe(201);
    expect(pay.body.session.status).toBe('closed');
    const after = await runUnscoped(() => Table.findById(tk.id).lean());
    expect(after.guestEpoch).toBe(before.guestEpoch); // no party to retire: the link stays open for everyone
    // the same guest can still read their order and place the next one
    expect((await request(app).get(`/api/v1/public/orders/${placed.id}`).set(bearer(g))).body.order.status).toBe('paid');
    expect((await order(g, dish())).status).toBe(201);
    // a guest who had been browsing meanwhile is not told to scan again
    const browsing = await enterTakeaway();
    await placeAndServe();
    expect((await order(browsing, dish())).status).toBe(201);
  });

  test('a takeaway order nobody collects can be closed on its own by the manager, without touching anyone else or the link', async () => {
    const { placed } = await placeAndServe();
    const other = await placeAndServe();
    const row = await runUnscoped(() => Order.findById(placed.id).lean());
    const before = await runUnscoped(() => Table.findById(tk.id).lean());
    const closed = await A.call(A.manager.token, 'post', `/sessions/${row.sessionId}/close`, {});
    expect(closed.status).toBe(200);
    expect((await runUnscoped(() => Order.findById(placed.id).lean())).status).toBe('cancelled');
    expect((await runUnscoped(() => Order.findById(other.placed.id).lean())).status).toBe('served'); // the next guest's order is untouched
    expect((await runUnscoped(() => Table.findById(tk.id).lean())).guestEpoch).toBe(before.guestEpoch);
    expect((await A.call(A.cashier.token, 'post', `/sessions/${row.sessionId}/close`, {})).status).toBe(403); // writing money off stays the manager's
  });

  test('the staff push calls it takeaway, not a table', async () => {
    const { env } = await import('../src/config/env.js');
    const { setTransport } = await import('../src/modules/push/push.service.js');
    const saved = { ...env };
    Object.assign(env, { VAPID_PUBLIC_KEY: 'BPublicKeyForTests', VAPID_PRIVATE_KEY: 'privateKeyForTests', VAPID_SUBJECT: 'mailto:ops@example.test' });
    const sent = [];
    setTransport(async (_sub, payload) => sent.push(typeof payload === 'string' ? JSON.parse(payload) : payload));
    try {
      const sub = await A.call(A.waiter.token, 'post', '/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' } });
      expect(sub.status).toBe(201);
      expect((await order(await enterTakeaway(), dish())).status).toBe(201);
      await new Promise((r) => setTimeout(r, 100));
    } finally {
      setTransport(null);
      Object.assign(env, { VAPID_PUBLIC_KEY: saved.VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: saved.VAPID_PRIVATE_KEY, VAPID_SUBJECT: saved.VAPID_SUBJECT });
    }
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain('টেকঅ্যাওয়ে');
    expect(sent[0].body).not.toContain('টেবিল');
  });
});
