import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { Payment } from '../src/models/Payment.js';
import { Order } from '../src/models/Order.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
beforeAll(async () => {
  await startDb();
  await Payment.init();
});
afterAll(stopDb);
beforeEach(clearDb);

const api = (t, method, path, body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);
const key = () => crypto.randomUUID();

async function setup(slug = 'alpha') {
  const w = await makeWorld(request, app, slug);
  const owner = w.owner.token;
  await api(owner, 'patch', '/restaurant', { vatPercent: 5, serviceChargePercent: 10 });
  const cat = (await api(owner, 'post', '/menu/categories', { nameBn: 'ভাত' })).body.category;
  const item = (await api(owner, 'post', '/menu/items', { categoryId: cat.id, nameBn: 'খিচুড়ি', price: 15000 })).body.item;
  const table = (await api(owner, 'post', '/tables', { label: '৫' })).body.table;
  const t2 = (await api(owner, 'post', '/tables', { label: '৬' })).body.table;
  const tok = { owner, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token };
  const place = async (t, qty = 1) => {
    const session = (await request(app).get(`/api/v1/public/r/${slug}/t/${t.qrToken}`)).body.sessionToken;
    return (await request(app).post('/api/v1/public/orders').set(bearer(session)).send({ clientOrderId: key(), items: [{ menuItemId: item.id, qty }] })).body.order;
  };
  const confirm = (o) => api(tok.waiter, 'patch', `/orders/${o.id}/confirm`, {});
  const serve = async (o) => {
    await confirm(o);
    for (const s of ['preparing', 'ready']) await api(tok.kitchen, 'patch', `/orders/${o.id}/status`, { status: s });
    await api(tok.waiter, 'patch', `/orders/${o.id}/status`, { status: 'served' });
    return o;
  };
  const served = async (t = table, qty = 1) => serve(await place(t, qty));
  const sessionOf = async (o) => (await api(tok.owner, 'get', `/orders/${o.id}`)).body.order.sessionId;
  const pay = (body, t = tok.cashier) => api(t, 'post', '/payments', body);
  const cash = (sessionId, orders, tendered, extra = {}) => pay({ sessionId, orderIds: orders.map((o) => o.id), method: 'cash', tendered, idempotencyKey: key(), ...extra });
  const mobile = (sessionId, orders, trxId, method = 'bkash', extra = {}) => pay({ sessionId, orderIds: orders.map((o) => o.id), method, trxId, idempotencyKey: key(), ...extra });
  const count = () => runUnscoped(() => Payment.countDocuments({}, { unscoped: true }));
  const status = (o) => runUnscoped(async () => (await Order.findById(o.id, null, { unscoped: true })).status);
  return { w, tok, table, t2, place, confirm, serve, served, sessionOf, pay, cash, mobile, count, status };
}

describe('paying cash', () => {
  test('the server adds up the amount, works out the change, marks the order paid and closes the table', async () => {
    const s = await setup();
    const o = await s.served(s.table, 2); // 30000 + 1500 + 3000 = 34500
    const sid = await s.sessionOf(o);
    const res = await s.cash(sid, [o], 50000);
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ method: 'cash', amount: 34500, tendered: 50000, change: 15500, trxId: null, refundedAmount: 0, sessionId: sid, orderIds: [o.id], receivedBy: s.w.cashier.id });
    expect(res.body.orders).toEqual([{ id: o.id, status: 'paid', paidAt: expect.any(String) }]);
    expect(res.body.session).toEqual({ id: sid, status: 'closed' });
    expect(await s.status(o)).toBe('paid');
    const got = await api(s.tok.cashier, 'get', `/sessions/${sid}`);
    expect(got.body.session.status).toBe('closed');
    expect(got.body.bill).toMatchObject({ total: 0, paid: 34500 });
    expect((await api(s.tok.cashier, 'get', '/sessions')).body.items).toEqual([]); // gone from the open tables
  });

  test('exact change leaves zero change; a short payment is refused and nothing changes', async () => {
    const s = await setup();
    const o = await s.served();
    const sid = await s.sessionOf(o);
    const short = await s.cash(sid, [o], 17249);
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('VALIDATION_ERROR');
    expect(short.body.error.details[0].path).toBe('tendered');
    expect(await s.count()).toBe(0);
    expect(await s.status(o)).toBe('served');
    const exact = await s.cash(sid, [o], 17250);
    expect(exact.body.payment).toMatchObject({ tendered: 17250, change: 0 });
  });

  test('money in the response matches what the order says, whatever the client believes', async () => {
    const s = await setup();
    const o = await s.served();
    const sid = await s.sessionOf(o);
    const res = await s.pay({ sessionId: sid, orderIds: [o.id], method: 'cash', tendered: 20000, amount: 1, idempotencyKey: key() });
    expect(res.status).toBe(400); // `amount` is not an accepted field
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await s.count()).toBe(0);
  });
});

describe('paying with bKash / Nagad / card', () => {
  test('mobile wallets record an uppercase TrxID; card needs none; no change is stored', async () => {
    const s = await setup();
    const a = await s.served();
    const b = await s.served(s.t2);
    const c = await s.served(s.t2);
    const res = await s.mobile(await s.sessionOf(a), [a], '9ab12cd34e');
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ method: 'bkash', trxId: '9AB12CD34E', tendered: null, change: null, amount: 17250 });
    const nagad = await s.mobile(await s.sessionOf(b), [b, c], 'NAGAD12345', 'nagad');
    expect(nagad.body.payment).toMatchObject({ method: 'nagad', amount: 34500 });
    const d = await s.served(s.table);
    const card = await s.pay({ sessionId: await s.sessionOf(d), orderIds: [d.id], method: 'card', idempotencyKey: key() });
    expect(card.status).toBe(201);
    expect(card.body.payment).toMatchObject({ method: 'card', trxId: null });
  });

  test('the same TrxID cannot be used twice; the second payment leaves its order untouched', async () => {
    const s = await setup();
    const a = await s.served();
    const b = await s.served(s.t2);
    expect((await s.mobile(await s.sessionOf(a), [a], 'ABCDEFGH12')).status).toBe(201);
    const dup = await s.mobile(await s.sessionOf(b), [b], 'abcdefgh12', 'nagad'); // even another wallet, and other casing
    expect(dup.status).toBe(409);
    expect(dup.body.error).toMatchObject({ code: 'DUPLICATE', details: { field: 'trxId' } });
    expect(await s.status(b)).toBe('served'); // rolled back
    expect(await s.count()).toBe(1);
    expect((await s.mobile(await s.sessionOf(b), [b], 'ZYXWVUTS99')).status).toBe(201);
  });

  test('another restaurant may use the same TrxID', async () => {
    const a = await setup();
    const b = await setup('beta');
    const oa = await a.served();
    const ob = await b.served();
    expect((await a.mobile(await a.sessionOf(oa), [oa], 'SAMETRX1234')).status).toBe(201);
    expect((await b.mobile(await b.sessionOf(ob), [ob], 'SAMETRX1234')).status).toBe(201);
  });

  test('field rules: wallets need a well-formed TrxID; cash needs tendered; others must not send them', async () => {
    const s = await setup();
    const o = await s.served();
    const sid = await s.sessionOf(o);
    const ids = [o.id];
    const bad = [
      { method: 'bkash' },
      { method: 'bkash', trxId: 'SHORT' },
      { method: 'nagad', trxId: 'WAYTOOLONGTRXID1' },
      { method: 'bkash', trxId: 'AB-CD-12345' },
      { method: 'cash' },
      { method: 'cash', tendered: 20000, trxId: 'ABCDEFGH12' },
      { method: 'card', tendered: 20000 },
      { method: 'card', trxId: 'ABCDEFGH12' },
      { method: 'cheque', tendered: 20000 },
      { method: 'cash', tendered: -1 },
      { method: 'cash', tendered: 20000.5 },
    ];
    for (const extra of bad) {
      const res = await s.pay({ sessionId: sid, orderIds: ids, idempotencyKey: key(), ...extra });
      expect([extra, res.status]).toEqual([extra, 400]);
    }
    for (const body of [{ sessionId: sid, orderIds: [], method: 'card' }, { sessionId: sid, orderIds: [o.id, o.id], method: 'card' }, { sessionId: sid, orderIds: ids, method: 'card', idempotencyKey: 'not-a-uuid' }, { sessionId: sid, orderIds: ids, method: 'card' }, { orderIds: ids, method: 'card', idempotencyKey: key() }, { sessionId: sid, orderIds: ids, method: 'card', idempotencyKey: key(), receivedBy: s.w.owner.id }, { sessionId: sid, orderIds: ids, method: 'card', idempotencyKey: key(), restaurantId: 'x' }]) {
      expect([body, (await s.pay(body)).status]).toEqual([body, 400]);
    }
    expect(await s.count()).toBe(0);
  });
});

describe('idempotency', () => {
  test('submitting the same key twice records one payment and returns the original', async () => {
    const s = await setup();
    const o = await s.served();
    const sid = await s.sessionOf(o);
    const body = { sessionId: sid, orderIds: [o.id], method: 'cash', tendered: 20000, idempotencyKey: key() };
    const first = await s.pay(body);
    const again = await s.pay(body); // the session is closed by now: the retry must still succeed
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(again.body.payment).toEqual(first.body.payment);
    expect(again.body.session.status).toBe('closed');
    expect(await s.count()).toBe(1);
  });

  test('two simultaneous submits of one key still record exactly one payment', async () => {
    const s = await setup();
    const o = await s.served();
    const sid = await s.sessionOf(o);
    const body = { sessionId: sid, orderIds: [o.id], method: 'cash', tendered: 20000, idempotencyKey: key() };
    const [x, y] = await Promise.all([s.pay(body), s.pay(body)]);
    expect([x.status, y.status].sort()).toEqual([200, 201]); // one recorded it, the other got that same payment back
    expect(x.body.payment.id).toBe(y.body.payment.id);
    expect(await s.count()).toBe(1);
    expect(await s.status(o)).toBe('paid');
  });

  test('the same key for a different payment is refused', async () => {
    const s = await setup();
    const a = await s.served();
    const b = await s.served(s.t2);
    const k = key();
    expect((await s.pay({ sessionId: await s.sessionOf(a), orderIds: [a.id], method: 'cash', tendered: 20000, idempotencyKey: k })).status).toBe(201);
    const other = await s.pay({ sessionId: await s.sessionOf(b), orderIds: [b.id], method: 'cash', tendered: 20000, idempotencyKey: k });
    expect(other.status).toBe(409);
    expect(other.body.error.code).toBe('DUPLICATE');
    expect(await s.status(b)).toBe('served');
  });

  test('two cashiers paying the same order with different keys: exactly one wins', async () => {
    const s = await setup();
    const o = await s.served();
    const sid = await s.sessionOf(o);
    const results = await Promise.all([s.cash(sid, [o], 20000), s.cash(sid, [o], 20000), s.cash(sid, [o], 20000)]);
    const codes = results.map((r) => r.status).sort();
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    for (const r of results.filter((r) => r.status !== 201)) expect(r.body.error.code).toBe('ORDER_STATE_INVALID');
    expect(await s.count()).toBe(1);
  });
});

describe('which orders may be paid', () => {
  test('an order that is not served yet is refused with the offending ids', async () => {
    const s = await setup();
    const ready = await s.served();
    const cooking = await s.place(s.table);
    await s.confirm(cooking);
    const sid = await s.sessionOf(ready);
    const res = await s.cash(sid, [ready, cooking], 99999);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'ORDER_STATE_INVALID', details: { orderIds: [cooking.id] } });
    expect(await s.count()).toBe(0);
    expect(await s.status(ready)).toBe('served');
  });

  test('a placed, rejected or cancelled order cannot be paid; a paid one cannot be paid again', async () => {
    const s = await setup();
    const paid = await s.served();
    const sid = await s.sessionOf(paid);
    const placed = await s.place(s.table);
    const rejected = await s.place(s.table);
    await api(s.tok.waiter, 'patch', `/orders/${rejected.id}/reject`, { reasonCode: 'out_of_stock' });
    for (const o of [placed, rejected]) expect((await s.cash(sid, [o], 99999)).status).toBe(409);
    expect((await s.cash(sid, [paid], 20000)).status).toBe(201);
    expect((await s.cash(sid, [paid], 20000)).status).toBe(409); // new key, already paid
    expect(await s.count()).toBe(1);
  });

  test('a subset of the orders may be paid; the table closes when the last one is', async () => {
    const s = await setup();
    const a = await s.served();
    const b = await s.served();
    const sid = await s.sessionOf(a);
    const first = await s.cash(sid, [a], 20000);
    expect(first.body.session).toEqual({ id: sid, status: 'open' });
    expect(await s.status(b)).toBe('served');
    const second = await s.cash(sid, [b], 20000);
    expect(second.body.session.status).toBe('closed');
  });

  test('the table stays open while an order is still being prepared or has not been accepted', async () => {
    const s = await setup();
    const done = await s.served();
    const unaccepted = await s.place(s.table);
    const sid = await s.sessionOf(done);
    const res = await s.cash(sid, [done], 20000);
    expect(res.body.session.status).toBe('open');
    await api(s.tok.waiter, 'patch', `/orders/${unaccepted.id}/reject`, { reasonCode: 'other' });
    const later = await s.served();
    expect((await s.cash(sid, [later], 20000)).body.session.status).toBe('closed'); // rejected orders do not hold the table
  });

  test('a billing session can be paid; a closed one cannot', async () => {
    const s = await setup();
    const o = await s.served();
    const sid = await s.sessionOf(o);
    await api(s.tok.cashier, 'post', `/sessions/${sid}/bill`);
    expect((await s.cash(sid, [o], 20000)).status).toBe(201);
    const closed = await s.cash(sid, [o], 20000);
    expect(closed.status).toBe(409);
    expect(closed.body.error.code).toBe('SESSION_CLOSED');
  });

  test('orders of another session, or unknown ids, are 404', async () => {
    const s = await setup();
    const a = await s.served(s.table);
    const b = await s.served(s.t2);
    const sid = await s.sessionOf(a);
    expect((await s.cash(sid, [b], 20000)).status).toBe(404);
    expect((await s.cash(sid, [a, b], 99999)).status).toBe(404);
    expect((await s.cash(sid, [{ id: 'a'.repeat(24) }], 20000)).status).toBe(404);
    expect((await s.cash('b'.repeat(24), [a], 20000)).status).toBe(404);
    expect(await s.count()).toBe(0);
    expect(await s.status(a)).toBe('served');
  });
});

describe('access, tenancy and audit', () => {
  test('cashier, manager and owner may take payments; waiter, kitchen and anonymous may not', async () => {
    const s = await setup();
    const orders = [await s.served(s.table), await s.served(s.t2), await s.served(s.t2), await s.served(s.table)];
    const sids = [await s.sessionOf(orders[0]), await s.sessionOf(orders[1])];
    for (const t of [s.tok.waiter, s.tok.kitchen]) {
      const res = await s.pay({ sessionId: sids[0], orderIds: [orders[0].id], method: 'card', idempotencyKey: key() }, t);
      expect(res.status).toBe(403);
    }
    expect((await request(app).post('/api/v1/payments').send({})).status).toBe(401);
    expect(await s.count()).toBe(0);
    expect((await s.pay({ sessionId: sids[0], orderIds: [orders[0].id], method: 'card', idempotencyKey: key() }, s.tok.manager)).status).toBe(201);
    expect((await s.pay({ sessionId: sids[1], orderIds: [orders[1].id], method: 'card', idempotencyKey: key() }, s.tok.owner)).status).toBe(201);
    const cashier = await s.pay({ sessionId: sids[1], orderIds: [orders[2].id], method: 'card', idempotencyKey: key() });
    expect(cashier.status).toBe(201);
    expect(cashier.body.payment.receivedBy).toBe(s.w.cashier.id);
  });

  test('a customer table token cannot pay', async () => {
    const s = await setup();
    const o = await s.served();
    const customer = (await request(app).get(`/api/v1/public/r/alpha/t/${s.table.qrToken}`)).body.sessionToken;
    const res = await s.pay({ sessionId: await s.sessionOf(o), orderIds: [o.id], method: 'card', idempotencyKey: key() }, customer);
    expect(res.status).toBe(401);
  });

  test('another restaurant\'s session and orders are a 404, and its payments are untouched', async () => {
    const a = await setup();
    const b = await setup('beta');
    const o = await a.served();
    const sid = await a.sessionOf(o);
    const res = await b.pay({ sessionId: sid, orderIds: [o.id], method: 'cash', tendered: 99999, idempotencyKey: key() });
    expect(res.status).toBe(404);
    expect(await a.status(o)).toBe('served');
    expect(await a.count()).toBe(0);
    // Even knowing the key of the other restaurant's payment reveals nothing.
    const k = key();
    expect((await a.pay({ sessionId: sid, orderIds: [o.id], method: 'cash', tendered: 20000, idempotencyKey: k })).status).toBe(201);
    const probe = await b.pay({ sessionId: sid, orderIds: [o.id], method: 'cash', tendered: 20000, idempotencyKey: k });
    expect(probe.status).toBe(404);
  });

  test('every payment writes one audit row without secrets', async () => {
    const s = await setup();
    const o = await s.served();
    const sid = await s.sessionOf(o);
    const res = await s.mobile(sid, [o], 'AUDITTRX123');
    const rows = await runUnscoped(() => AuditLog.find({ action: 'payment.create' }, null, { unscoped: true }));
    expect(rows).toHaveLength(1);
    expect(String(rows[0].actorId)).toBe(s.w.cashier.id);
    expect(String(rows[0].entityId)).toBe(res.body.payment.id);
    expect(rows[0].after).toMatchObject({ method: 'bkash', amount: 17250, trxId: 'AUDITTRX123', orderIds: [o.id] });
    expect(JSON.stringify(rows[0].after)).not.toMatch(/token|password|hash|pin/i);
  });

  test('a failed payment writes no audit row', async () => {
    const s = await setup();
    const o = await s.served();
    await s.cash(await s.sessionOf(o), [o], 100); // too little
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'payment.create' }, { unscoped: true }))).toBe(0);
  });
});

// ---- D97: tips ---------------------------------------------------------------------------------------------------
// A tip is what the guest adds on top of the bill. It is not part of the sale: no VAT, not in the reports' gross or net,
// and not refundable through the app. The cashier types it; the server only checks it is a sane whole number of paisa.
describe('tips (D97)', () => {
  const BILL = 17250; // one khichuri: 15000 + 5% VAT 750 + 10% service 1500

  test('cash: the guest hands over bill + tip, the change is worked out from both, the sale amount is untouched', async () => {
    const s = await setup();
    const o = await s.served();
    const res = await s.cash(await s.sessionOf(o), [o], 20000, { tip: 2000 });
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ method: 'cash', amount: BILL, tip: 2000, tendered: 20000, change: 750 });
  });

  test('cash: enough for the bill but not for the tip is refused, and nothing is recorded', async () => {
    const s = await setup();
    const o = await s.served();
    const res = await s.cash(await s.sessionOf(o), [o], BILL, { tip: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0]).toMatchObject({ path: 'tendered' });
    expect(await s.count()).toBe(0);
    expect(await s.status(o)).toBe('served');
  });

  test('bKash: the TrxID covers bill + tip; the stored amount is still just the bill', async () => {
    const s = await setup();
    const o = await s.served();
    const res = await s.mobile(await s.sessionOf(o), [o], 'TRX1234567', 'bkash', { tip: 500 });
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ method: 'bkash', amount: BILL, tip: 500, trxId: 'TRX1234567' });
  });

  test('no tip is 0, whether it is left out or sent as 0', async () => {
    const s = await setup();
    const a = await s.served(s.table);
    const b = await s.served(s.t2);
    expect((await s.cash(await s.sessionOf(a), [a], BILL)).body.payment.tip).toBe(0);
    expect((await s.cash(await s.sessionOf(b), [b], BILL, { tip: 0 })).body.payment.tip).toBe(0);
  });

  test.each([
    ['a negative tip', -1],
    ['a fraction of a paisa', 10.5],
    ['text', '500'],
    ['more than the bill (a typo with an extra zero)', BILL + 1],
  ])('refuses %s', async (_name, tip) => {
    const s = await setup();
    const o = await s.served();
    const res = await s.cash(await s.sessionOf(o), [o], 99999, { tip });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await s.count()).toBe(0);
  });

  test('a tip as large as the bill is allowed (the cap is "not more than the bill")', async () => {
    const s = await setup();
    const o = await s.served();
    expect((await s.cash(await s.sessionOf(o), [o], BILL * 2, { tip: BILL })).status).toBe(201);
  });

  test('a retry with the same key and tip is the same payment; the same key with another tip is refused', async () => {
    const s = await setup();
    const o = await s.served();
    const sessionId = await s.sessionOf(o);
    const idempotencyKey = key();
    const body = { sessionId, orderIds: [o.id], method: 'cash', tendered: 20000, tip: 2000, idempotencyKey };
    const first = await s.pay(body);
    const again = await s.pay(body);
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(again.body.payment.id).toBe(first.body.payment.id);
    expect((await s.pay({ ...body, tip: 1000 })).status).toBe(409);
    expect(await s.count()).toBe(1);
  });

  test('the audit row of the payment carries the tip', async () => {
    const s = await setup();
    const o = await s.served();
    await s.cash(await s.sessionOf(o), [o], 20000, { tip: 2000 });
    const row = await runUnscoped(() => AuditLog.findOne({ action: 'payment.create' }, null, { unscoped: true }).lean());
    expect(row.after).toMatchObject({ amount: BILL, tip: 2000 });
  });

  test('the sales report counts tips apart: gross and net stay the sales, and another restaurant sees none of it', async () => {
    const s = await setup();
    const other = await setup('beta');
    const o = await s.served();
    await s.cash(await s.sessionOf(o), [o], 20000, { tip: 2000 });
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
    const mine = (await api(s.tok.owner, 'get', `/reports/sales?from=${day}&to=${day}`)).body;
    expect(mine).toMatchObject({ gross: BILL, net: BILL, tips: 2000, tipCount: 1 });
    const theirs = (await api(other.tok.owner, 'get', `/reports/sales?from=${day}&to=${day}`)).body;
    expect(theirs).toMatchObject({ tips: 0, tipCount: 0 });
  });

  test('a refund can never go beyond the sale: the tip is not refundable here', async () => {
    const s = await setup();
    const o = await s.served();
    const paid = (await s.cash(await s.sessionOf(o), [o], 20000, { tip: 2000 })).body.payment;
    const res = await api(s.tok.cashier, 'post', '/refunds', { paymentId: paid.id, orderId: o.id, amount: BILL + 1, reasonCode: 'quality_issue' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});
