import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { ORDER_STATUSES } from '../src/models/enums.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { createFlow } from './flowHelpers.js';

// P4-07: the order state machine, exhaustively. docs/02_AppFlow.md §3.1 is turned into one function (`expected`) that
// says, for every (current status × action × role), what the API must answer. Then every combination is tried: the
// only way an order may change is a documented transition by a role that is allowed to make it, and everything else
// is 403 (wrong role) or 409 ORDER_STATE_INVALID (wrong moment), leaving the order exactly as it was.
const app = createApp();
let f;

beforeAll(async () => {
  await startDb();
  await clearDb();
  f = await createFlow(app, 'machine');
}, 120_000);
afterAll(stopDb);

const ROLES = ['owner', 'manager', 'cashier', 'waiter', 'kitchen'];
const WAITER_UP = ['waiter', 'manager', 'owner'];
const KITCHEN_UP = ['kitchen', 'manager', 'owner'];
const CASHIER_UP = ['cashier', 'manager', 'owner'];

// action → how to call it, who may, from which status, and where it leads.
const ACTIONS = {
  confirm: { to: 'confirmed', from: ['placed'], roles: WAITER_UP, send: (o, t) => f.call(t, 'patch', `/orders/${o.orderId}/confirm`, {}) },
  reject: { to: 'rejected', from: ['placed'], roles: WAITER_UP, send: (o, t) => f.call(t, 'patch', `/orders/${o.orderId}/reject`, { reasonCode: 'duplicate' }) },
  cancel: { to: 'cancelled', from: ['placed', 'confirmed', 'preparing'], roles: WAITER_UP, send: (o, t) => f.call(t, 'patch', `/orders/${o.orderId}/cancel`, { reasonCode: 'customer_request' }) },
  preparing: { to: 'preparing', from: ['confirmed'], roles: KITCHEN_UP, send: (o, t) => f.call(t, 'patch', `/orders/${o.orderId}/status`, { status: 'preparing' }) },
  ready: { to: 'ready', from: ['preparing'], roles: KITCHEN_UP, send: (o, t) => f.call(t, 'patch', `/orders/${o.orderId}/status`, { status: 'ready' }) },
  served: { to: 'served', from: ['ready'], roles: WAITER_UP, send: (o, t) => f.call(t, 'patch', `/orders/${o.orderId}/status`, { status: 'served' }) },
  pay: {
    to: 'paid',
    from: ['served'],
    roles: CASHIER_UP,
    send: (o, t) => f.call(t, 'post', '/payments', { sessionId: o.sessionId ?? '000000000000000000000001', orderIds: [o.orderId], method: 'cash', tendered: o.total + 1000, idempotencyKey: crypto.randomUUID() }),
  },
};

/** What the spec says: 'ok', 403 or 409. (Pay on an unbilled-or-missing session may also be 404; handled in the test.) */
function expected(action, from, role) {
  const a = ACTIONS[action];
  if (!a.roles.includes(role)) return 403;
  if (!a.from.includes(from)) return 409;
  // Once confirmed, only a manager or owner may cancel (02 §3.1: "manager+, reason required").
  if (action === 'cancel' && from !== 'placed' && !['manager', 'owner'].includes(role)) return 403;
  return 'ok';
}

const combos = ORDER_STATUSES.flatMap((from) => Object.keys(ACTIONS).flatMap((action) => ROLES.map((role) => [from, action, role, expected(action, from, role)])));

describe('the table covers what the spec says', () => {
  test('the 8 statuses are the ones the machine knows, and every documented transition has a way to be made', () => {
    expect([...ORDER_STATUSES].sort()).toEqual(['cancelled', 'confirmed', 'paid', 'placed', 'preparing', 'ready', 'rejected', 'served']);
    const edges = [];
    for (const [name, a] of Object.entries(ACTIONS)) for (const from of a.from) edges.push(`${from} → ${a.to} (${name})`);
    expect(edges.sort()).toEqual(
      [
        'placed → confirmed (confirm)', 'placed → rejected (reject)', 'placed → cancelled (cancel)', 'confirmed → cancelled (cancel)', 'preparing → cancelled (cancel)',
        'confirmed → preparing (preparing)', 'preparing → ready (ready)', 'ready → served (served)', 'served → paid (pay)',
      ].sort(),
    );
  });

  test('rejected, cancelled and paid are terminal: nothing leaves them, for any role', () => {
    for (const from of ['rejected', 'cancelled', 'paid']) for (const action of Object.keys(ACTIONS)) for (const role of ROLES) expect(expected(action, from, role)).not.toBe('ok');
  });
});

describe('every status × action × role', () => {
  const shared = {};
  beforeAll(async () => {
    for (const from of ORDER_STATUSES) shared[from] = await f.orderIn(from);
  }, 120_000);

  const failures = combos.filter((c) => c[3] !== 'ok');
  const successes = combos.filter((c) => c[3] === 'ok');

  test('there are plenty of both kinds (guards against an empty matrix)', () => {
    expect(failures.length).toBeGreaterThan(250);
    expect(successes.length).toBe(Object.values(ACTIONS).reduce((n, a) => n + a.from.length * a.roles.length, 0) - 2); // 2 = the waiter cancelling an already confirmed or an already preparing order
  });

  test.each(failures)('%s ← %s by %s → %s, and the order is untouched', async (from, action, role, want) => {
    const o = shared[from];
    const res = await ACTIONS[action].send(o, f.tok[role]);
    if (action === 'pay' && want === 409) expect([404, 409]).toContain(res.status); // an order that never reached the cashier may not even be in the session
    else expect([from, action, role, res.status]).toEqual([from, action, role, want]);
    expect((await f.getOrder(o.orderId)).status).toBe(from);
    if (want === 403) expect(res.body.error.code).toBe('ROLE_FORBIDDEN');
    else expect(['ORDER_STATE_INVALID', 'NOT_FOUND', 'SESSION_CLOSED']).toContain(res.body.error.code);
  });

  test.each(successes)('%s ← %s by %s → ok, and the order lands in the documented status', async (from, action, role) => {
    const o = await f.orderIn(from);
    if (action === 'pay') await f.bill(o.sessionId);
    const res = await ACTIONS[action].send(o, f.tok[role]);
    expect([from, action, role, res.status < 300]).toEqual([from, action, role, true]);
    expect((await f.getOrder(o.orderId)).status).toBe(ACTIONS[action].to);
  });
});

describe('the customer’s own cancel', () => {
  test.each(ORDER_STATUSES)('from %s: only a placed order can be cancelled, by the table that placed it', async (from) => {
    const o = await f.orderIn(from);
    const res = await request(app).post(`/api/v1/public/orders/${o.orderId}/cancel`).set(bearer(o.guest));
    if (from === 'placed') {
      expect(res.status).toBe(200);
      expect((await f.getOrder(o.orderId)).status).toBe('cancelled');
    } else if (from === 'paid') {
      // Paying closed the table's session: that party's token may no longer write at all (tableTokenEpoch.test.js).
      expect([res.status, res.body.error.code]).toEqual([401, 'TABLE_TOKEN_INVALID']);
      expect((await f.getOrder(o.orderId)).status).toBe('paid');
    } else {
      expect(res.status).toBe(409);
      expect((await f.getOrder(o.orderId)).status).toBe(from);
    }
  });

  test('another table cannot cancel it, whatever its status', async () => {
    const o = await f.orderIn('placed');
    const stranger = await f.guestToken(await f.newTable('stranger'));
    expect((await request(app).post(`/api/v1/public/orders/${o.orderId}/cancel`).set(bearer(stranger))).status).toBe(404);
    expect((await f.getOrder(o.orderId)).status).toBe('placed');
  });
});

describe('statuses that nobody may request', () => {
  test.each([['paid'], ['placed'], ['confirmed'], ['rejected'], ['cancelled'], ['PREPARING'], [''], [null], [1], ['preparing '], [['ready']], [{ $ne: 'x' }]])('PATCH /orders/:id/status {status: %p} is a 400 for every role, even owner', async (status) => {
    const o = await f.orderIn('confirmed');
    for (const role of ROLES.filter((r) => r !== 'cashier')) {
      const res = await f.call(f.tok[role], 'patch', `/orders/${o.orderId}/status`, { status });
      expect([role, status, res.status]).toEqual([role, status, 400]);
    }
    expect((await f.getOrder(o.orderId)).status).toBe('confirmed');
  });

  test('the same goes for sneaking a status in through the other endpoints', async () => {
    const o = await f.orderIn('placed');
    expect((await f.call(f.tok.owner, 'patch', `/orders/${o.orderId}/confirm`, { status: 'paid' })).status).toBe(400);
    expect((await f.call(f.tok.owner, 'patch', `/orders/${o.orderId}/reject`, { reasonCode: 'duplicate', status: 'paid' })).status).toBe(400);
    expect((await f.call(f.tok.owner, 'patch', `/orders/${o.orderId}/cancel`, { status: 'paid' })).status).toBe(400);
    expect((await f.getOrder(o.orderId)).status).toBe('placed');
  });
});

describe('rules around the edges of the machine', () => {
  test('cancelling a confirmed or preparing order needs a reason, and the reason must be one of the list', async () => {
    for (const from of ['confirmed', 'preparing']) {
      const o = await f.orderIn(from);
      expect((await f.call(f.tok.manager, 'patch', `/orders/${o.orderId}/cancel`, {})).status).toBe(400); // no reason
      expect((await f.call(f.tok.manager, 'patch', `/orders/${o.orderId}/cancel`, { reasonCode: 'because' })).status).toBe(400); // not on the list
      expect((await f.getOrder(o.orderId)).status).toBe(from);
      expect((await f.call(f.tok.manager, 'patch', `/orders/${o.orderId}/cancel`, { reasonCode: 'kitchen_issue', note: 'গ্যাস শেষ' })).status).toBe(200);
    }
  });

  test('a rejection needs a reason from its own list, which is not the cancel list', async () => {
    const o = await f.orderIn('placed');
    for (const bad of [undefined, 'customer_request', 'nope', '']) {
      const res = await f.call(f.tok.waiter, 'patch', `/orders/${o.orderId}/reject`, bad === undefined ? {} : { reasonCode: bad });
      expect(res.status).toBe(400);
    }
    expect((await f.call(f.tok.waiter, 'patch', `/orders/${o.orderId}/reject`, { reasonCode: 'kitchen_closed' })).status).toBe(200);
  });

  test('an edit is only possible while placed: confirming with items on a confirmed order is a 409 that changes nothing', async () => {
    const o = await f.orderIn('confirmed');
    const res = await f.call(f.tok.waiter, 'patch', `/orders/${o.orderId}/confirm`, { items: [{ menuItemId: f.items.side.id, qty: 9 }] });
    expect(res.status).toBe(409);
    expect((await f.getOrder(o.orderId)).total).toBe(o.total);
  });

  test('a waiter’s own order starts confirmed, and the kitchen sees it at once; a customer’s does not', async () => {
    const t = await f.newTable('src');
    const byWaiter = f.ok(await f.call(f.tok.waiter, 'post', '/orders', { clientOrderId: crypto.randomUUID(), tableId: t.id, items: [{ menuItemId: f.items.main.id, qty: 1 }] }), 201).order;
    expect(byWaiter.status).toBe('confirmed');
    const byGuest = await f.place(await f.newTable('src2'));
    expect(byGuest.order.status).toBe('placed');
    const queue = f.ok(await f.call(f.tok.kitchen, 'get', '/kitchen/orders')).items.map((x) => x.id);
    expect(queue).toContain(byWaiter.id);
    expect(queue).not.toContain(byGuest.order.id);
  });

  test('the kitchen never sees an order that has not been confirmed, nor one that is already served or paid', async () => {
    const placed = await f.orderIn('placed');
    const served = await f.orderIn('served');
    const queue = f.ok(await f.call(f.tok.kitchen, 'get', '/kitchen/orders')).items.map((x) => x.id);
    expect(queue).not.toContain(placed.orderId);
    expect(queue).not.toContain(served.orderId);
  });
});
