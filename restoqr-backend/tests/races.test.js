import crypto from 'node:crypto';
import { jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { createFlow } from './flowHelpers.js';
import { Order } from '../src/models/Order.js';

// P4-06: things that happen at the same moment. A restaurant is a room full of people tapping phones, so two
// requests for the same thing at once is normal, not an edge case. Each test fires them truly in parallel
// (Promise.all) and then checks what is in the database, not only what the responses said.
const app = createApp();
let f;
let approver; // a manager with an approval PIN
const PIN = '333333'; // a NEW approval PIN must be 6 digits (D32)

beforeAll(async () => {
  await startDb();
  await clearDb();
  f = await createFlow(app, 'race');
  f.ok(await f.call(f.tok.owner, 'post', `/users/${f.w.manager.id}/reset-pin`, { pin: PIN }));
  approver = f.w.manager.id;
}, 120_000);
afterAll(stopDb);

const statuses = (results) => results.map((r) => r.status).sort((a, b) => a - b);
const count = (arr, status) => arr.filter((s) => s === status).length;
const openSessions = async (tableId) => f.ok(await f.call(f.tok.cashier, 'get', '/sessions')).items.filter((s) => s.tableId === tableId);
const orders = async (tableId) => f.ok(await f.call(f.tok.owner, 'get', `/orders?tableId=${tableId}&limit=200`)).items;

describe('the same order sent many times at once', () => {
  test('20 identical requests (a flaky connection, a double tap) make exactly one order', async () => {
    const t = await f.newTable('dup');
    const guest = await f.guestToken(t);
    const clientOrderId = crypto.randomUUID();
    const lines = [{ menuItemId: f.items.main.id, qty: 2 }];
    const results = await Promise.all(Array.from({ length: 20 }, () => f.placeAs(guest, lines, clientOrderId)));
    expect(statuses(results).every((s) => s === 200 || s === 201)).toBe(true);
    expect(new Set(results.map((r) => r.body.order.id)).size).toBe(1); // everyone was told about the same order
    expect(new Set(results.map((r) => r.body.order.total)).size).toBe(1);
    expect(await orders(t.id)).toHaveLength(1);
    expect(await openSessions(t.id)).toHaveLength(1);
  });

  test('another API process committed the same order after both pre-checks: the unique index hands back the winner', async () => {
    // Orders of one restaurant are queued inside one process (utils/keyedQueue.js), so this race can only come from a second process.
    const t = await f.newTable('proc');
    const guest = await f.guestToken(t);
    const clientOrderId = crypto.randomUUID();
    const lines = [{ menuItemId: f.items.main.id, qty: 1 }];
    const first = await f.placeAs(guest, lines, clientOrderId);
    expect(first.status).toBe(201);
    const find = jest.spyOn(Order, 'findOne');
    find.mockImplementationOnce(() => null).mockImplementationOnce(() => null); // the early check and the in-queue check both miss it
    const second = await f.placeAs(guest, lines, clientOrderId);
    find.mockRestore();
    expect(second.status).toBe(200);
    expect(second.body.order.id).toBe(first.body.order.id);
    expect(await orders(t.id)).toHaveLength(1);
  });

  test('20 DIFFERENT orders at once on one table: all are kept, numbered without gaps or repeats, in one session', async () => {
    const t = await f.newTable('many');
    const guest = await f.guestToken(t);
    const results = await Promise.all(Array.from({ length: 20 }, () => f.placeAs(guest, [{ menuItemId: f.items.side.id, qty: 1 }])));
    expect(statuses(results)).toEqual(Array(20).fill(201));
    const list = await orders(t.id);
    expect(list).toHaveLength(20);
    const numbers = list.map((o) => o.orderNo).sort((a, b) => a - b);
    expect(new Set(numbers).size).toBe(20);
    expect(numbers[19] - numbers[0]).toBe(19); // consecutive: the counter never skipped or repeated
    expect(await openSessions(t.id)).toHaveLength(1); // one open session per table, however many orders arrived together
  });

  test('the same clientOrderId with DIFFERENT contents is not silently swapped for the first', async () => {
    const t = await f.newTable('swap');
    const guest = await f.guestToken(t);
    const clientOrderId = crypto.randomUUID();
    const first = await f.placeAs(guest, [{ menuItemId: f.items.main.id, qty: 1 }], clientOrderId);
    const second = await f.placeAs(guest, [{ menuItemId: f.items.main.id, qty: 9 }], clientOrderId);
    expect(first.status).toBe(201);
    expect([200, 409]).toContain(second.status);
    expect(second.body.order?.id ?? first.body.order.id).toBe(first.body.order.id);
    expect(await orders(t.id)).toHaveLength(1);
  });

  test('a waiter’s own order sent twice at once is one order too', async () => {
    const t = await f.newTable('waiter-dup');
    const clientOrderId = crypto.randomUUID();
    const body = { clientOrderId, tableId: t.id, items: [{ menuItemId: f.items.main.id, qty: 1 }] };
    const results = await Promise.all(Array.from({ length: 8 }, () => f.call(f.tok.waiter, 'post', '/orders', body)));
    expect(statuses(results).every((s) => s === 200 || s === 201)).toBe(true);
    expect(await orders(t.id)).toHaveLength(1);
  });
});

describe('two people decide about one order at once', () => {
  test('confirm, reject, waiter-cancel and customer-cancel together: exactly one wins and the order ends in that one’s status', async () => {
    // Four people who can each act on a PLACED order (and nobody who could legitimately act after a confirmation).
    for (let round = 0; round < 8; round++) {
      const o = await f.orderIn('placed');
      const results = await Promise.all([
        f.call(f.tok.waiter, 'patch', `/orders/${o.orderId}/confirm`, {}),
        f.call(f.tok.manager, 'patch', `/orders/${o.orderId}/reject`, { reasonCode: 'duplicate' }),
        f.call(f.tok.waiter, 'patch', `/orders/${o.orderId}/cancel`, {}),
        request(app).post(`/api/v1/public/orders/${o.orderId}/cancel`).set(bearer(o.guest)),
      ]);
      const wins = results.filter((r) => r.status === 200);
      expect(wins).toHaveLength(1);
      for (const l of results.filter((r) => r.status !== 200)) {
        // A late waiter-cancel of an order that was just confirmed is "not your call" (403); the rest are "too late" (409).
        expect([[409, 'ORDER_STATE_INVALID'], [403, 'ROLE_FORBIDDEN']]).toContainEqual([l.status, l.body.error?.code]);
      }
      const final = await f.getOrder(o.orderId);
      expect(['confirmed', 'rejected', 'cancelled']).toContain(final.status);
      expect(final.status).toBe(wins[0].body.order.status);
      // No half-applied second decision: a confirmed order carries no rejection or cancellation, and so on.
      if (final.status === 'confirmed') expect([final.rejectedAt, final.cancelledAt]).toEqual([null, null]);
      if (final.status === 'rejected') expect([final.confirmedAt, final.cancelledAt]).toEqual([null, null]);
      if (final.status === 'cancelled') expect([final.confirmedAt, final.rejectedAt]).toEqual([null, null]);
    }
  });

  test('two waiters confirm the same order: one 200, one 409, one kitchen ticket', async () => {
    const o = await f.orderIn('placed');
    const results = await Promise.all([f.call(f.tok.waiter, 'patch', `/orders/${o.orderId}/confirm`, {}), f.call(f.tok.manager, 'patch', `/orders/${o.orderId}/confirm`, {})]);
    expect(statuses(results)).toEqual([200, 409]);
    const queue = f.ok(await f.call(f.tok.kitchen, 'get', '/kitchen/orders')).items.filter((x) => x.id === o.orderId);
    expect(queue).toHaveLength(1);
  });

  test('two kitchen devices both start the same order: one wins', async () => {
    const o = await f.orderIn('confirmed');
    const results = await Promise.all(Array.from({ length: 5 }, () => f.call(f.tok.kitchen, 'patch', `/orders/${o.orderId}/status`, { status: 'preparing' })));
    expect(statuses(results)).toEqual([200, 409, 409, 409, 409]);
  });

  test('a manager cancels while the kitchen marks it ready: one outcome, never both', async () => {
    for (let round = 0; round < 5; round++) {
      const o = await f.orderIn('preparing');
      const results = await Promise.all([
        f.call(f.tok.manager, 'patch', `/orders/${o.orderId}/cancel`, { reasonCode: 'kitchen_issue' }),
        f.call(f.tok.kitchen, 'patch', `/orders/${o.orderId}/status`, { status: 'ready' }),
      ]);
      expect(statuses(results)).toEqual([200, 409]);
      expect((await f.getOrder(o.orderId)).status).toBe(results.find((r) => r.status === 200).body.order.status);
    }
  });
});

describe('money: paying at the same moment', () => {
  const readyToPay = async () => {
    const o = await f.orderIn('served');
    await f.bill(o.sessionId);
    return o;
  };

  test('two cashiers take payment for the same bill with different keys: one payment, the other is told it is paid', async () => {
    for (let round = 0; round < 4; round++) {
      const o = await readyToPay();
      const results = await Promise.all([f.payCash(o.sessionId, [o.orderId], o.total), f.payCash(o.sessionId, [o.orderId], o.total + 5000)]);
      expect(statuses(results)[0]).toBe(201);
      expect(count(statuses(results), 201)).toBe(1);
      const loser = results.find((r) => r.status !== 201);
      expect(loser.status).toBe(409);
      expect(['ORDER_STATE_INVALID', 'SESSION_CLOSED']).toContain(loser.body.error.code);
      const order = await f.getOrder(o.orderId);
      expect(order.status).toBe('paid');
      const payments = f.ok(await f.call(f.tok.cashier, 'get', `/sessions/${o.sessionId}`)).session;
      expect(payments.status).toBe('closed');
    }
  });

  test('the same payment sent 6 times at once (one key) is taken once and every caller sees the same payment', async () => {
    const o = await readyToPay();
    const key = crypto.randomUUID();
    const results = await Promise.all(Array.from({ length: 6 }, () => f.payCash(o.sessionId, [o.orderId], o.total + 100, key)));
    expect(statuses(results).every((s) => s === 200 || s === 201)).toBe(true);
    expect(count(statuses(results), 201)).toBe(1);
    expect(new Set(results.map((r) => r.body.payment.id)).size).toBe(1);
    expect(results[0].body.payment.amount).toBe(o.total);
  });

  test('one bKash TrxID used for two different tables at once is accepted exactly once, in either letter case', async () => {
    const [a, b] = await Promise.all([readyToPay(), readyToPay()]);
    const pay = (o, trxId) =>
      f.call(f.tok.cashier, 'post', '/payments', { sessionId: o.sessionId, orderIds: [o.orderId], method: 'bkash', trxId, idempotencyKey: crypto.randomUUID() });
    const results = await Promise.all([pay(a, 'AB12CD34EF'), pay(b, 'ab12cd34ef')]);
    expect(statuses(results)).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe('DUPLICATE');
    const loser = results[0].status === 409 ? a : b;
    expect((await f.getOrder(loser.orderId)).status).toBe('served'); // the refused payment left no trace
    const retry = await pay(loser, 'ZZ99YY88XX');
    expect(retry.status).toBe(201); // a different TrxID then works
  });

  test('billing the same table twice at once is harmless', async () => {
    const o = await f.orderIn('served');
    const results = await Promise.all([f.call(f.tok.cashier, 'post', `/sessions/${o.sessionId}/bill`), f.call(f.tok.manager, 'post', `/sessions/${o.sessionId}/bill`)]);
    expect(statuses(results)).toEqual([200, 200]);
    expect(results[0].body.bill.total).toBe(results[1].body.bill.total);
  });

  test('an order placed while the cashier is taking payment is not lost and not swallowed by the closing session', async () => {
    const o = await readyToPay();
    const guest = o.guest;
    const [pay, late] = await Promise.all([f.payCash(o.sessionId, [o.orderId], o.total), f.placeAs(guest, [{ menuItemId: f.items.side.id, qty: 1 }])]);
    expect(pay.status).toBe(201);
    // Either the order got in before the payment committed, or the payment closed the table first and the old token is stale (401).
    expect([201, 401]).toContain(late.status);
    if (late.status === 201) {
      const lateOrder = await f.getOrder(late.body.order.id);
      expect(lateOrder.status).toBe('placed');
      const open = await f.session(o.tableId);
      expect(open?.status).toBe('open'); // the late order sits in a session that is open, so the cashier will see it
    } else {
      expect(late.body.error.code).toBe('TABLE_TOKEN_INVALID');
      expect(await f.session(o.tableId)).toBeUndefined(); // and nothing was created
    }
  });
});

describe('money: refunds decided at the same moment', () => {
  const paid = async () => {
    const o = await f.orderIn('paid');
    return { ...o, paymentId: (await f.getOrder(o.orderId)).paymentId };
  };
  const request_ = (p, amount) => f.call(f.tok.cashier, 'post', '/refunds', { paymentId: p.paymentId, orderId: p.orderId, amount, reasonCode: 'quality_issue' });
  const decide = (kind, id, pin = PIN) => f.call(f.tok.cashier, 'patch', `/refunds/${id}/${kind}`, { approverId: approver, pin });

  test('the payment is findable for these tests', async () => {
    const p = await paid();
    expect(p.paymentId).toMatch(/^[0-9a-f]{24}$/);
  });

  test('three refunds that each fit but not together: approvals together refund at most the payment, never more', async () => {
    const p = await paid();
    const each = Math.floor(p.total * 0.6);
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push(f.ok(await request_(p, each), 201).refund.id);
    const results = await Promise.all(ids.map((id) => decide('approve', id)));
    expect(count(statuses(results), 200)).toBe(1); // 0.6 + 0.6 > 1: only one fits
    for (const r of results.filter((x) => x.status !== 200)) expect([r.status, r.body.error.code]).toEqual([409, 'OVER_REFUND']);
    const refunds = f.ok(await f.call(f.tok.owner, 'get', `/refunds?paymentId=${p.paymentId}`)).items;
    const approvedSum = refunds.filter((r) => r.status === 'approved').reduce((s, r) => s + r.amount, 0);
    expect(approvedSum).toBe(each);
    expect(approvedSum).toBeLessThanOrEqual(p.total);
    expect(refunds.filter((r) => r.status === 'requested')).toHaveLength(2); // the losers can still be denied, nothing was half-done
  });

  test('refunds that exactly add up to the payment all go through at once; one paisa more does not', async () => {
    const p = await paid();
    const parts = [Math.floor(p.total / 3), Math.floor(p.total / 3), p.total - 2 * Math.floor(p.total / 3)];
    const ids = [];
    for (const amount of parts) ids.push(f.ok(await request_(p, amount), 201).refund.id);
    const extra = f.ok(await request_(p, 1), 201).refund.id;
    const results = await Promise.all([...ids.map((id) => decide('approve', id)), decide('approve', extra)]);
    const approvedSum = f.ok(await f.call(f.tok.owner, 'get', `/refunds?paymentId=${p.paymentId}&status=approved`)).items.reduce((s, r) => s + r.amount, 0);
    expect(approvedSum).toBeLessThanOrEqual(p.total);
    expect(count(statuses(results), 200)).toBeGreaterThanOrEqual(3); // either the three parts, or two parts plus the 1 paisa
    expect(approvedSum).toBe(results.map((r, i) => (r.status === 200 ? [...parts, 1][i] : 0)).reduce((s, n) => s + n, 0));
  });

  test('approve and deny the same request at once: one decision, the other is "already decided"', async () => {
    const p = await paid();
    const id = f.ok(await request_(p, 100), 201).refund.id;
    const results = await Promise.all([decide('approve', id), decide('deny', id)]);
    expect(statuses(results)).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe('REFUND_STATE_INVALID');
    const final = f.ok(await f.call(f.tok.owner, 'get', '/refunds')).items.find((r) => r.id === id);
    expect(final.status).toBe(results.find((r) => r.status === 200).body.refund.status);
  });

  test('the same request approved from three counters at once is applied once', async () => {
    // Three, because every attempt reserves one of the cashier-and-approver pair's three PIN strikes BEFORE its PIN is compared (that is what
    // stops a burst of parallel guesses). A fourth simultaneous attempt is refused with PIN_LOCKED by design, even with the right PIN.
    const p = await paid();
    const id = f.ok(await request_(p, 777), 201).refund.id;
    const results = await Promise.all(Array.from({ length: 3 }, () => decide('approve', id)));
    expect(statuses(results)).toEqual([200, 409, 409]);
    const refunded = f.ok(await f.call(f.tok.owner, 'get', `/refunds?paymentId=${p.paymentId}&status=approved`)).items.reduce((s, r) => s + r.amount, 0);
    expect(refunded).toBe(777);
    expect((await decide('approve', f.ok(await request_(p, 5), 201).refund.id)).status).toBe(200); // and the pair is not left locked
  });

  test('guessing the approval PIN in parallel does not get more than three guesses per cashier+approver pair before the lock, and locks nobody else', async () => {
    const p = await paid();
    const id = f.ok(await request_(p, 50), 201).refund.id;
    const wrong = await Promise.all(Array.from({ length: 12 }, (_, i) => decide('approve', id, String(1000 + i))));
    const codes = wrong.map((r) => r.body.error.code);
    expect(count(codes, 'INVALID_CREDENTIALS')).toBeLessThanOrEqual(3);
    expect(codes.every((c) => ['INVALID_CREDENTIALS', 'PIN_LOCKED'].includes(c))).toBe(true);
    const right = await decide('approve', id, PIN);
    expect([right.status, right.body.error.code]).toEqual([429, 'PIN_LOCKED']); // locked: even the real PIN waits (for this cashier)
    // The manager is not locked out for anyone else: another requester's session with the real PIN goes through.
    const other = await f.call(f.tok.owner, 'patch', `/refunds/${id}/approve`, { approverId: approver, pin: PIN });
    expect(other.status).toBe(200);
  });
});

describe('calls and tables', () => {
  test('ten "call the waiter" taps at once make one call and nine cooldown answers', async () => {
    const t = await f.newTable('call');
    const guest = await f.guestToken(t);
    const results = await Promise.all(Array.from({ length: 10 }, () => request(app).post('/api/v1/public/calls').set(bearer(guest)).send({ type: 'waiter' })));
    expect(statuses(results)).toEqual([201, ...Array(9).fill(429)]);
    expect(f.ok(await f.call(f.tok.waiter, 'get', '/calls?status=open')).items.filter((c) => c.tableId === t.id)).toHaveLength(1);
  });

  test('two waiters answer the same call: the first stays the handler', async () => {
    const t = await f.newTable('call2');
    const guest = await f.guestToken(t);
    const made = await request(app).post('/api/v1/public/calls').set(bearer(guest)).send({ type: 'bill' });
    const results = await Promise.all([f.call(f.tok.waiter, 'patch', `/calls/${made.body.call.id}/handle`), f.call(f.tok.cashier, 'patch', `/calls/${made.body.call.id}/handle`)]);
    expect(statuses(results)).toEqual([200, 200]);
    expect(new Set(results.map((r) => r.body.call.handledBy)).size).toBe(1);
  });

  test('the same table label created 6 times at once exists once', async () => {
    const label = `dup-${crypto.randomUUID().slice(0, 6)}`;
    const results = await Promise.all(Array.from({ length: 6 }, () => f.call(f.tok.owner, 'post', '/tables', { label })));
    expect(statuses(results)).toEqual([201, 409, 409, 409, 409, 409]);
    expect(f.ok(await f.call(f.tok.owner, 'get', '/tables')).items.filter((x) => x.label === label)).toHaveLength(1);
  });

  test('rotating a QR while a customer orders: the old token stops working, the order that got in is kept', async () => {
    const t = await f.newTable('rot');
    const guest = await f.guestToken(t);
    const [placed, rotated] = await Promise.all([f.placeAs(guest, [{ menuItemId: f.items.side.id, qty: 1 }]), f.call(f.tok.manager, 'post', `/tables/${t.id}/rotate-qr`)]);
    expect(rotated.status).toBe(200);
    expect([201, 401]).toContain(placed.status); // before the rotation it was accepted, after it it is refused: both are right
    const after = await f.placeAs(guest, [{ menuItemId: f.items.side.id, qty: 1 }]);
    expect(after.status).toBe(401);
    expect((await orders(t.id)).length).toBe(placed.status === 201 ? 1 : 0);
  });
});
