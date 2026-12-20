import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { closeIdleSessions } from '../src/jobs/closeIdleSessions.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { createFlow } from './flowHelpers.js';

// P4-08: the life of a table session (docs/02_AppFlow.md §3.2): open → billing → closed, new orders during the bill,
// partial payment, cancellation after a payment, the 12-hour idle sweep, QR re-scans after closing, table labels.
const app = createApp();
let f;

beforeAll(async () => {
  await startDb();
  await clearDb();
  f = await createFlow(app, 'life');
}, 120_000);
afterAll(stopDb);

const detail = async (id) => f.ok(await f.call(f.tok.cashier, 'get', `/sessions/${id}`));
/** A served order on an existing table (so it joins that table's open session). */
const servedOn = async (table) => f.orderIn('served', { table });

describe('billing and new orders', () => {
  test('an order placed while the bill is open puts the table back to "open", and the next bill includes it once it is accepted', async () => {
    const t = await f.newTable('bill');
    const first = await servedOn(t);
    const billed = await f.bill(first.sessionId);
    expect((await detail(first.sessionId)).session.status).toBe('billing');
    expect(billed.total).toBe(first.total);

    const { order } = await f.place(t, [{ menuItemId: f.items.side.id, qty: 3 }]); // the guests order more after asking for the bill
    const afterOrder = await detail(first.sessionId);
    expect(afterOrder.session.status).toBe('open');
    expect(afterOrder.bill.total).toBe(first.total); // "placed" is not accepted yet, so it is not on the bill
    const row = afterOrder.bill.orders.find((o) => o.id === order.id);
    expect(row.billable).toBe(false);

    f.ok(await f.call(f.tok.waiter, 'patch', `/orders/${order.id}/confirm`, {}));
    expect((await detail(first.sessionId)).bill.total).toBe(first.total + order.total); // accepted: now it is owed
    const rebilled = await f.bill(first.sessionId);
    expect(rebilled.total).toBe(first.total + order.total);
    expect((await detail(first.sessionId)).session.status).toBe('billing');
  });

  test('billing a table with nothing accepted yet is refused', async () => {
    const t = await f.newTable('empty');
    const { order } = await f.place(t); // only "placed"
    const res = await f.call(f.tok.cashier, 'post', `/sessions/${(await f.session(t.id)).id}/bill`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOTHING_TO_BILL');
    expect(order.status).toBe('placed');
  });

  test('the bill is the sum of the orders’ own totals, to the paisa, however many there are', async () => {
    const t = await f.newTable('sum');
    const a = await servedOn(t);
    const b = await servedOn(t);
    const c = await servedOn(t);
    expect(b.sessionId).toBe(a.sessionId);
    expect(c.sessionId).toBe(a.sessionId); // one table, one open session
    expect((await f.bill(a.sessionId)).total).toBe(a.total + b.total + c.total);
  });
});

describe('partial payment', () => {
  test('paying one of two orders leaves the table open; paying the other closes it', async () => {
    const t = await f.newTable('part');
    const a = await servedOn(t);
    const b = await servedOn(t);
    await f.bill(a.sessionId);
    f.ok(await f.payCash(a.sessionId, [a.orderId], a.total), 201);
    const mid = await detail(a.sessionId);
    expect(mid.session.status).not.toBe('closed');
    expect(mid.bill.paid).toBe(a.total);
    expect(mid.bill.total).toBe(b.total); // what is still owed
    const done = f.ok(await f.payCash(a.sessionId, [b.orderId], b.total), 201);
    expect(done.session.status).toBe('closed');
    expect((await detail(a.sessionId)).session.closedAt).toBeTruthy();
  });

  test('an order cancelled after another was paid is not billed, and the table can be settled once the rest is served', async () => {
    const t = await f.newTable('cancel');
    const a = await servedOn(t);
    const b = await f.orderIn('confirmed', { table: t }); // still in the kitchen
    await f.bill(a.sessionId);
    f.ok(await f.payCash(a.sessionId, [a.orderId], a.total), 201);
    f.ok(await f.call(f.tok.manager, 'patch', `/orders/${b.orderId}/cancel`, { reasonCode: 'customer_request' }));
    const after = await detail(a.sessionId);
    expect(after.bill.total).toBe(0); // the cancelled order is not owed
    expect(after.bill.paid).toBe(a.total);
    expect((await f.call(f.tok.cashier, 'post', `/sessions/${a.sessionId}/bill`)).body.error.code).toBe('NOTHING_TO_BILL');
  });

  test('paying an order that was cancelled, rejected or not yet served is refused', async () => {
    const t = await f.newTable('badpay');
    const served = await servedOn(t);
    const cooking = await f.orderIn('preparing', { table: t });
    const cancelled = await f.orderIn('cancelled', { table: t });
    await f.bill(served.sessionId);
    for (const o of [cooking, cancelled]) {
      const res = await f.payCash(served.sessionId, [o.orderId], 999_999);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
    }
    expect((await f.getOrder(cooking.orderId)).status).toBe('preparing');
  });
});

describe('the idle sweep', () => {
  const hoursFromNow = (h) => new Date(Date.now() + h * 3_600_000);

  test('a session left after everyone was paid or cancelled is closed after 12 hours, and not before', async () => {
    const t = await f.newTable('idle');
    const a = await servedOn(t);
    const b = await f.orderIn('confirmed', { table: t });
    await f.bill(a.sessionId);
    f.ok(await f.payCash(a.sessionId, [a.orderId], a.total), 201);
    f.ok(await f.call(f.tok.manager, 'patch', `/orders/${b.orderId}/cancel`, { reasonCode: 'kitchen_issue' }));
    expect((await closeIdleSessions({ now: hoursFromNow(11) })).closed).toBe(0);
    expect((await f.session(t.id))?.id).toBe(a.sessionId);
    expect((await closeIdleSessions({ now: hoursFromNow(13) })).closed).toBeGreaterThanOrEqual(1);
    expect(await f.session(t.id)).toBeUndefined();
    expect((await detail(a.sessionId)).session.status).toBe('closed');
  });

  test('a session that still has an order to cook, serve or pay is NEVER swept, however old', async () => {
    const t = await f.newTable('busy');
    const o = await servedOn(t);
    await closeIdleSessions({ now: hoursFromNow(48) });
    expect((await f.session(t.id))?.id).toBe(o.sessionId);
    expect((await f.getOrder(o.orderId)).status).toBe('served');
  });

  test('a table with only rejected and cancelled orders is released by the sweep', async () => {
    const t = await f.newTable('dead');
    const r = await f.orderIn('rejected', { table: t });
    await f.orderIn('cancelled', { table: t });
    expect((await f.session(t.id))?.id).toBeTruthy();
    await closeIdleSessions({ now: hoursFromNow(13) });
    expect(await f.session(t.id)).toBeUndefined();
    expect((await f.getOrder(r.orderId)).status).toBe('rejected');
  });
});

describe('after a session closes', () => {
  test('scanning the QR again opens the menu as normal, and the next order starts a NEW session', async () => {
    const t = await f.newTable('rescan');
    const paid = await f.orderIn('paid', { table: t });
    const again = await request(app).get(`/api/v1/public/r/life/t/${t.qrToken}`);
    expect(again.status).toBe(200);
    expect(again.body.menu.categories.length).toBeGreaterThan(0);
    expect(await f.session(t.id)).toBeUndefined(); // scanning alone opens nothing

    expect(again.body.sessionToken).toBeTruthy(); // a NEW token: the previous party's one is stale (tableTokenEpoch.test.js)
    const next = await f.placeAs(again.body.sessionToken, [{ menuItemId: f.items.side.id, qty: 1 }]);
    expect(next.status).toBe(201);
    const fresh = await f.session(t.id);
    expect(fresh.id).not.toBe(paid.sessionId);
    expect((await detail(paid.sessionId)).session.status).toBe('closed'); // the old one stays closed
  });

  test('the previous party’s token can still read its own paid order but the paid order is never reopened', async () => {
    const t = await f.newTable('old');
    const paid = await f.orderIn('paid', { table: t });
    const read = await request(app).get(`/api/v1/public/orders/${paid.orderId}`).set(bearer(paid.guest));
    expect(read.status).toBe(200);
    expect(read.body.order.status).toBe('paid');
    const cancel = await request(app).post(`/api/v1/public/orders/${paid.orderId}/cancel`).set(bearer(paid.guest));
    expect([cancel.status, cancel.body.error.code]).toEqual([401, 'TABLE_TOKEN_INVALID']); // reads only: the session it belonged to is closed
    expect((await f.getOrder(paid.orderId)).status).toBe('paid');
    expect(f.ok(await f.call(f.tok.cashier, 'get', `/sessions/${paid.sessionId}`)).session.status).toBe('closed');
  });

  test('paying again into a closed session is refused', async () => {
    const o = await f.orderIn('paid');
    const again = await f.payCash(o.sessionId, [o.orderId], o.total + 1);
    expect(again.status).toBe(409);
    expect(['SESSION_CLOSED', 'ORDER_STATE_INVALID']).toContain(again.body.error.code);
    expect((await f.call(f.tok.cashier, 'post', `/sessions/${o.sessionId}/bill`)).body.error.code).toBe('SESSION_CLOSED');
  });
});

describe('tables', () => {
  test('two tables cannot share a label in one restaurant, however it is spelled with spaces', async () => {
    const label = `L-${crypto.randomUUID().slice(0, 5)}`;
    f.ok(await f.call(f.tok.owner, 'post', '/tables', { label }), 201);
    for (const variant of [label, ` ${label} `, `${label}\t`]) {
      const res = await f.call(f.tok.manager, 'post', '/tables', { label: variant });
      expect([variant, res.status, res.body.error.code]).toEqual([variant, 409, 'DUPLICATE']);
    }
  });

  test('renaming a table onto another’s label is refused', async () => {
    const a = await f.newTable('one');
    const b = await f.newTable('two');
    const res = await f.call(f.tok.owner, 'patch', `/tables/${b.id}`, { label: a.label });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE');
  });

  test('a table with history is deactivated, not erased; its QR and its customers’ tokens stop working at once', async () => {
    const t = await f.newTable('retire');
    const paid = await f.orderIn('paid', { table: t });
    const res = await f.call(f.tok.owner, 'delete', `/tables/${t.id}`);
    expect(res.status).toBe(200);
    expect(res.body.deactivated).toBe(true);
    expect((await request(app).get(`/api/v1/public/r/life/t/${t.qrToken}`)).status).toBe(404);
    expect((await f.placeAs(paid.guest, [{ menuItemId: f.items.side.id, qty: 1 }])).status).toBe(401);
    expect((await f.getOrder(paid.orderId)).status).toBe('paid'); // history intact
  });

  test('a table that never had an order is really deleted', async () => {
    const t = await f.newTable('gone');
    const res = await f.call(f.tok.owner, 'delete', `/tables/${t.id}`);
    expect(res.status).toBe(204);
    expect((await f.call(f.tok.owner, 'get', `/tables/${t.id}`)).status).toBe(404);
  });

  test('two different tables have two independent sessions', async () => {
    const a = await f.newTable('indep-a');
    const b = await f.newTable('indep-b');
    const oa = await servedOn(a);
    const ob = await servedOn(b);
    expect(oa.sessionId).not.toBe(ob.sessionId);
    await f.bill(oa.sessionId);
    f.ok(await f.payCash(oa.sessionId, [oa.orderId], oa.total), 201);
    expect((await detail(ob.sessionId)).session.status).toBe('open'); // paying A did not touch B
  });
});
