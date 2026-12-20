import request from 'supertest';
import mongoose from '../src/config/mongoose.js';
import { createApp } from '../src/app.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Table } from '../src/models/Table.js';
import { TableSession } from '../src/models/TableSession.js';
import { runUnscoped } from '../src/utils/tenantContext.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { createFlow } from './flowHelpers.js';

// "Close the table without payment" (owner/manager): a party walked out. The unpaid orders are written off, the table is
// freed, and the next party starts a clean bill with a token of their own (docs/06_Plan.md D32).
const app = createApp();
let f;
beforeAll(async () => {
  await startDb();
  await clearDb();
  f = await createFlow(app, 'walkout');
}, 120_000);
afterAll(stopDb);

const close = (token, id, body = {}) => request(app).post(`/api/v1/sessions/${id}/close`).set(bearer(token)).send(body);

describe('POST /sessions/:id/close', () => {
  test('writes off a served order: orders cancelled, session closed, epoch bumped, audited with the amount', async () => {
    const o = await f.orderIn('served');
    const res = await close(f.tok.manager, o.sessionId, { note: 'ছেড়ে চলে গেছে' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sessionId: o.sessionId, status: 'closed', cancelledCount: 1, writtenOff: o.total });

    const order = await f.getOrder(o.orderId);
    expect(order.status).toBe('cancelled');
    expect(await f.session(o.tableId)).toBeUndefined(); // no longer an open table
    const table = await runUnscoped(() => Table.findById(o.tableId));
    expect(table.guestEpoch).toBeGreaterThan(0);
    const session = await runUnscoped(() => TableSession.findById(o.sessionId));
    expect(session).toMatchObject({ isOpen: false, status: 'closed' });
    const audit = await runUnscoped(() => AuditLog.findOne({ action: 'session.close_unpaid', entityId: o.sessionId }));
    expect(audit.after).toMatchObject({ writtenOff: o.total, note: 'ছেড়ে চলে গেছে' });
    expect(audit.after.orderIds).toEqual([o.orderId]);
  });

  test('the next party gets a clean bill, and the old party’s token can no longer order', async () => {
    const o = await f.orderIn('served');
    await close(f.tok.owner, o.sessionId);
    const old = await f.placeAs(o.guest, [{ menuItemId: f.items.side.id, qty: 1 }]);
    expect([old.status, old.body.error?.code]).toEqual([401, 'TABLE_TOKEN_INVALID']);

    const next = await f.place(o.table, [{ menuItemId: f.items.side.id, qty: 1 }]);
    const fresh = await f.session(o.tableId);
    expect(fresh.id).not.toBe(o.sessionId);
    expect(next.order.status).toBe('placed');
  });

  test('an order nobody accepted yet is cancelled too, and counts as nothing written off', async () => {
    const o = await f.orderIn('placed');
    const res = await close(f.tok.manager, o.sessionId);
    expect(res.body).toMatchObject({ cancelledCount: 1, writtenOff: 0 });
    expect((await f.getOrder(o.orderId)).status).toBe('cancelled');
  });

  test('refused while an order is still being cooked, and nothing changes', async () => {
    const o = await f.orderIn('preparing');
    const res = await close(f.tok.manager, o.sessionId);
    expect([res.status, res.body.error.code]).toEqual([409, 'ORDER_STATE_INVALID']);
    expect((await f.getOrder(o.orderId)).status).toBe('preparing');
    expect(await f.session(o.tableId)).toBeTruthy();
  });

  test('paid orders in the session stay paid (only unpaid ones are written off)', async () => {
    const first = await f.orderIn('served');
    const second = await f.place(first.table, [{ menuItemId: f.items.side.id, qty: 1 }]);
    const ok = (r, s = 200) => { expect(r.status).toBe(s); return r.body; };
    ok(await f.call(f.tok.waiter, 'patch', `/orders/${second.order.id}/confirm`, {}));
    await f.bill(first.sessionId);
    ok(await f.payCash(first.sessionId, [first.orderId], first.total), 201);
    // `second` is confirmed (cooking) so closing is refused; walk it to served first.
    await f.call(f.tok.kitchen, 'patch', `/orders/${second.order.id}/status`, { status: 'preparing' });
    await f.call(f.tok.kitchen, 'patch', `/orders/${second.order.id}/status`, { status: 'ready' });
    await f.call(f.tok.waiter, 'patch', `/orders/${second.order.id}/status`, { status: 'served' });
    const res = await close(f.tok.owner, first.sessionId);
    expect(res.body.cancelledCount).toBe(1);
    expect((await f.getOrder(first.orderId)).status).toBe('paid');
    expect((await f.getOrder(second.order.id)).status).toBe('cancelled');
  });

  test('closing twice is 409 SESSION_CLOSED; an unknown id is 404', async () => {
    const o = await f.orderIn('served');
    expect((await close(f.tok.manager, o.sessionId)).status).toBe(200);
    const again = await close(f.tok.manager, o.sessionId);
    expect([again.status, again.body.error.code]).toEqual([409, 'SESSION_CLOSED']);
    expect((await close(f.tok.manager, '64b7f0c2a1b2c3d4e5f60718')).status).toBe(404);
  });

  test('only the owner and a manager may do it: cashier, waiter, kitchen and anonymous callers cannot', async () => {
    const o = await f.orderIn('served');
    for (const role of ['cashier', 'waiter', 'kitchen']) expect((await close(f.tok[role], o.sessionId)).status).toBe(403);
    expect((await request(app).post(`/api/v1/sessions/${o.sessionId}/close`).send({})).status).toBe(401);
    expect((await f.getOrder(o.orderId)).status).toBe('served');
  });

  test('another restaurant cannot close this one’s session (404)', async () => {
    const other = await createFlow(app, 'walkout-b');
    const o = await f.orderIn('served');
    expect((await close(other.tok.owner, o.sessionId)).status).toBe(404);
    expect((await f.getOrder(o.orderId)).status).toBe('served');
  });

  test('the body is strict: unknown fields are rejected', async () => {
    const o = await f.orderIn('served');
    expect((await close(f.tok.manager, o.sessionId, { writtenOff: 0 })).status).toBe(400);
  });
});

describe('a table with 200 orders', () => {
  test('refuses the 201st with 409 SESSION_FULL (the raw update used to skip the schema cap)', async () => {
    const t = await f.newTable('full');
    const guest = await f.guestToken(t);
    const first = await f.placeAs(guest, [{ menuItemId: f.items.cheap.id, qty: 1 }]);
    expect(first.status).toBe(201);
    const session = await f.session(t.id);
    // Fill the list with 199 more ids directly: the cap is about the list length, not about real orders.
    const filler = Array.from({ length: 199 }, () => new mongoose.Types.ObjectId());
    await runUnscoped(() => TableSession.updateOne({ _id: session.id }, { $push: { orderIds: { $each: filler } } }));
    const over = await f.placeAs(guest, [{ menuItemId: f.items.cheap.id, qty: 1 }]);
    expect([over.status, over.body.error?.code]).toEqual([409, 'SESSION_FULL']);
  });
});
