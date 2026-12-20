import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { Payment } from '../src/models/Payment.js';
import { Refund } from '../src/models/Refund.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { hashSecret } from '../src/modules/auth/auth.service.js';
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
const PIN = '2468';

async function setup(slug = 'alpha') {
  const w = await makeWorld(request, app, slug);
  const owner = w.owner.token;
  await api(owner, 'patch', '/restaurant', { vatPercent: 5, serviceChargePercent: 10 });
  const cat = (await api(owner, 'post', '/menu/categories', { nameBn: 'ভাত' })).body.category;
  const item = (await api(owner, 'post', '/menu/items', { categoryId: cat.id, nameBn: 'খিচুড়ি', price: 15000 })).body.item;
  const table = (await api(owner, 'post', '/tables', { label: '৫' })).body.table;
  const tok = { owner, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token };
  // Owner and manager get an approval PIN (set straight in the database; the users API is tested elsewhere).
  const pinHash = await hashSecret(PIN);
  for (const u of [w.owner, w.manager]) await runUnscoped(() => User.updateOne({ _id: u.id }, { pinHash }, { unscoped: true }));

  /** A paid cash order: 17250 per portion. Returns `{ payment, order }`. */
  const paid = async (qty = 1) => {
    const session = (await request(app).get(`/api/v1/public/r/${slug}/t/${table.qrToken}`)).body.sessionToken;
    const o = (await request(app).post('/api/v1/public/orders').set(bearer(session)).send({ clientOrderId: key(), items: [{ menuItemId: item.id, qty }] })).body.order;
    await api(tok.waiter, 'patch', `/orders/${o.id}/confirm`, {});
    for (const st of ['preparing', 'ready']) await api(tok.kitchen, 'patch', `/orders/${o.id}/status`, { status: st });
    await api(tok.waiter, 'patch', `/orders/${o.id}/status`, { status: 'served' });
    const sessionId = (await api(owner, 'get', `/orders/${o.id}`)).body.order.sessionId;
    const res = await api(tok.cashier, 'post', '/payments', { sessionId, orderIds: [o.id], method: 'cash', tendered: 99999999, idempotencyKey: key() });
    return { payment: res.body.payment, order: o };
  };
  const ask = (p, amount, extra = {}, t = tok.cashier) => api(t, 'post', '/refunds', { paymentId: p.payment.id, orderId: p.order.id, amount, reasonCode: 'wrong_item', ...extra });
  const approve = (id, approver = w.manager.id, pin = PIN, t = tok.cashier, extra = {}) => api(t, 'patch', `/refunds/${id}/approve`, { approverId: approver, pin, ...extra });
  const deny = (id, approver = w.manager.id, pin = PIN, t = tok.cashier, extra = {}) => api(t, 'patch', `/refunds/${id}/deny`, { approverId: approver, pin, ...extra });
  const payment = (p) => runUnscoped(() => Payment.findById(p.payment.id, null, { unscoped: true }));
  const refund = (id) => runUnscoped(() => Refund.findById(id, null, { unscoped: true }));
  const audits = (action) => runUnscoped(() => AuditLog.find({ action }, null, { unscoped: true }));
  return { w, tok, paid, ask, approve, deny, payment, refund, audits };
}

describe('requesting a refund', () => {
  test('a cashier asks; the requester and status come from the server and no money moves yet', async () => {
    const s = await setup();
    const p = await s.paid();
    const res = await s.ask(p, 5000, { reasonCode: 'quality_issue', note: 'ঠান্ডা ছিল' });
    expect(res.status).toBe(201);
    expect(res.body.refund).toMatchObject({ paymentId: p.payment.id, orderId: p.order.id, amount: 5000, reasonCode: 'quality_issue', note: 'ঠান্ডা ছিল', status: 'requested', requestedBy: s.w.cashier.id, decidedBy: null, decidedVia: null, decidedAt: null });
    expect((await s.payment(p)).refundedAmount).toBe(0);
    const [row] = await s.audits('refund.request');
    expect(row).toMatchObject({ entity: 'refund' });
    expect(String(row.actorId)).toBe(s.w.cashier.id);
    expect(row.after).toMatchObject({ amount: 5000, reasonCode: 'quality_issue' });
  });

  test('the whole payment can be asked for, but not a paisa more (and not again once it is approved)', async () => {
    const s = await setup();
    const p = await s.paid();
    const over = await s.ask(p, 17251);
    expect(over.status).toBe(409);
    expect(over.body.error).toMatchObject({ code: 'OVER_REFUND', details: { remaining: 17250 } });
    expect((await s.ask(p, 17250)).status).toBe(201);
    const first = (await s.ask(p, 10000)).body.refund;
    expect((await s.approve(first.id)).status).toBe(200);
    const again = await s.ask(p, 7251);
    expect(again.body.error).toMatchObject({ code: 'OVER_REFUND', details: { remaining: 7250 } });
  });

  test('"other" needs a note; amounts are positive whole paisa; unknown fields are refused', async () => {
    const s = await setup();
    const p = await s.paid();
    for (const bad of [{ reasonCode: 'other' }, { reasonCode: 'other', note: '  ' }, { reasonCode: 'rude' }, { note: 'x'.repeat(301) }, { status: 'approved' }, { requestedBy: s.w.owner.id }, { restaurantId: 'x' }]) {
      const res = await s.ask(p, 100, bad);
      expect([bad, res.status]).toEqual([bad, 400]);
    }
    for (const amount of [0, -1, 10.5, '100']) expect((await s.ask(p, amount)).status).toBe(400);
    expect((await s.ask(p, 100, { reasonCode: 'other', note: 'গ্রাহক অসন্তুষ্ট' })).status).toBe(201);
    expect(await runUnscoped(() => Refund.countDocuments({}, { unscoped: true }))).toBe(1);
  });

  test('the order must belong to the payment; unknown or other-restaurant payments are 404', async () => {
    const s = await setup();
    const other = await setup('beta');
    const p = await s.paid();
    const p2 = await s.paid();
    expect((await api(s.tok.cashier, 'post', '/refunds', { paymentId: p.payment.id, orderId: p2.order.id, amount: 100, reasonCode: 'wrong_item' })).status).toBe(404);
    expect((await api(s.tok.cashier, 'post', '/refunds', { paymentId: 'a'.repeat(24), orderId: p.order.id, amount: 100, reasonCode: 'wrong_item' })).status).toBe(404);
    expect((await other.ask(p, 100, {}, other.tok.cashier)).status).toBe(404);
  });

  test('cashier, manager and owner may ask; waiter, kitchen and anonymous may not', async () => {
    const s = await setup();
    const p = await s.paid();
    for (const t of [s.tok.cashier, s.tok.manager, s.tok.owner]) expect((await s.ask(p, 100, {}, t)).status).toBe(201);
    for (const t of [s.tok.waiter, s.tok.kitchen]) expect((await s.ask(p, 100, {}, t)).status).toBe(403);
    expect((await request(app).post('/api/v1/refunds').send({})).status).toBe(401);
  });
});

describe('approving', () => {
  test('the manager\'s PIN on the cashier\'s device approves it: both people recorded, payment updated', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 5000)).body.refund;
    const res = await s.approve(r.id);
    expect(res.status).toBe(200);
    expect(res.body.refund).toMatchObject({ id: r.id, status: 'approved', decidedBy: s.w.manager.id, decidedVia: s.w.cashier.id, requestedBy: s.w.cashier.id, decidedAt: expect.any(String) });
    expect((await s.payment(p)).refundedAmount).toBe(5000);
    const [row] = await s.audits('refund.approve');
    expect(String(row.actorId)).toBe(s.w.manager.id);
    expect(row.after).toMatchObject({ decidedBy: s.w.manager.id, decidedVia: s.w.cashier.id, amount: 5000 });
  });

  test('an owner may approve too, and a logged-in manager may use their own PIN on another person\'s request', async () => {
    const s = await setup();
    const p = await s.paid();
    const a = (await s.ask(p, 1000)).body.refund;
    expect((await s.approve(a.id, s.w.owner.id)).status).toBe(200);
    const b = (await s.ask(p, 1000, {}, s.tok.owner)).body.refund;
    const res = await s.approve(b.id, s.w.manager.id, PIN, s.tok.manager); // manager at their own screen
    expect(res.body.refund).toMatchObject({ decidedBy: s.w.manager.id, decidedVia: s.w.manager.id });
  });

  test('the requester cannot approve their own request, and that is not counted as a wrong PIN', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 1000, {}, s.tok.manager)).body.refund; // the manager asks
    for (let i = 0; i < 5; i++) {
      const res = await s.approve(r.id, s.w.manager.id, PIN, s.tok.manager);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('SELF_APPROVAL');
    }
    expect((await s.approve(r.id, s.w.owner.id)).status).toBe(200); // another approver is not locked out
    expect((await s.deny(r.id, s.w.owner.id)).status).toBe(409);
  });

  test('a wrong PIN is 401 and counts; the third locks THAT cashier out of THAT approver (429), not the approver for anyone else', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 1000)).body.refund;
    for (let i = 0; i < 3; i++) {
      const res = await s.approve(r.id, s.w.manager.id, '0000');
      expect([res.status, res.body.error.code]).toEqual([401, 'INVALID_CREDENTIALS']);
    }
    const locked = await s.approve(r.id);
    expect([locked.status, locked.body.error.code]).toEqual([429, 'PIN_LOCKED']); // even the right PIN, for this cashier
    expect((await s.refund(r.id)).status).toBe('requested');
    expect((await s.payment(p)).refundedAmount).toBe(0);
    const [lock] = await s.audits('auth.pin_locked');
    expect(String(lock.actorId)).toBe(s.w.cashier.id); // the cashier who guessed, not the manager
    expect(String(lock.entityId)).toBe(s.w.manager.id);
    expect(await s.audits('auth.pin_locked')).toHaveLength(1);

    // The cashier can still use a different approver...
    const r2 = (await s.ask(p, 1000)).body.refund;
    expect((await s.approve(r2.id, s.w.owner.id)).status).toBe(200);
    // ...and the manager is NOT locked out for others: the owner's session (another requester) approves with the manager's PIN,
    // and so does the manager at their own screen for someone else's request.
    expect((await s.approve(r.id, s.w.manager.id, PIN, s.tok.owner)).status).toBe(200);
    const r3 = (await s.ask(p, 1000, {}, s.tok.owner)).body.refund;
    expect((await s.approve(r3.id, s.w.manager.id, PIN, s.tok.manager)).status).toBe(200);
  });

  test('only an active manager or owner of this restaurant can be the approver', async () => {
    const s = await setup();
    const other = await setup('beta');
    const p = await s.paid();
    const r = (await s.ask(p, 1000, {}, s.tok.owner)).body.refund; // asked by the owner, so the cashier is a different person
    for (const id of [s.w.cashier.id, s.w.waiter.id, other.w.manager.id, 'a'.repeat(24)]) expect((await s.approve(r.id, id)).status).toBe(404);
    await api(s.tok.owner, 'post', `/users/${s.w.manager.id}/deactivate`, {});
    expect((await s.approve(r.id, s.w.manager.id)).status).toBe(404);
    expect((await s.refund(r.id)).status).toBe('requested');
  });

  test('PIN must look like a PIN, and the body takes nothing else', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 1000)).body.refund;
    for (const body of [{ approverId: s.w.manager.id }, { approverId: s.w.manager.id, pin: '12' }, { approverId: s.w.manager.id, pin: 'abcd' }, { approverId: s.w.manager.id, pin: PIN, status: 'approved' }, { pin: PIN }]) {
      expect([body, (await api(s.tok.cashier, 'patch', `/refunds/${r.id}/approve`, body)).status]).toEqual([body, 400]);
    }
  });

  test('waiters and kitchen cannot decide; another restaurant\'s refund is a 404', async () => {
    const s = await setup();
    const other = await setup('beta');
    const p = await s.paid();
    const r = (await s.ask(p, 1000)).body.refund;
    for (const t of [s.tok.waiter, s.tok.kitchen]) expect((await s.approve(r.id, s.w.manager.id, PIN, t)).status).toBe(403);
    expect((await other.approve(r.id, other.w.manager.id, PIN, other.tok.cashier)).status).toBe(404);
    expect((await other.deny(r.id, other.w.manager.id, PIN, other.tok.cashier)).status).toBe(404);
    expect((await api(s.tok.cashier, 'patch', `/refunds/not-an-id/approve`, { approverId: s.w.manager.id, pin: PIN })).status).toBe(404);
  });
});

describe('denying', () => {
  test('denied refunds move no money and keep the approver\'s note', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 5000)).body.refund;
    const res = await s.deny(r.id, s.w.manager.id, PIN, s.tok.cashier, { note: 'খাবার ঠিকই ছিল' });
    expect(res.status).toBe(200);
    expect(res.body.refund).toMatchObject({ status: 'denied', decidedBy: s.w.manager.id, decidedVia: s.w.cashier.id, decisionNote: 'খাবার ঠিকই ছিল' });
    expect((await s.payment(p)).refundedAmount).toBe(0);
    const [row] = await s.audits('refund.deny');
    expect(row.after).toMatchObject({ decidedBy: s.w.manager.id, decidedVia: s.w.cashier.id });
    expect((await s.ask(p, 17250)).status).toBe(201); // nothing was used up
  });

  test('deny needs the PIN too: wrong PIN counts toward the lock and the refund stays requested', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 1000)).body.refund;
    expect((await s.deny(r.id, s.w.manager.id, '9999')).status).toBe(401);
    expect((await s.refund(r.id)).status).toBe('requested');
  });
});

describe('a decided refund is final', () => {
  test('it cannot be approved, denied or changed again', async () => {
    const s = await setup();
    const p = await s.paid();
    const a = (await s.ask(p, 1000)).body.refund;
    const b = (await s.ask(p, 1000)).body.refund;
    await s.approve(a.id);
    await s.deny(b.id);
    for (const [fn, id] of [[s.approve, a.id], [s.deny, a.id], [s.approve, b.id], [s.deny, b.id]]) {
      const res = await fn(id);
      expect([res.status, res.body.error.code]).toEqual([409, 'REFUND_STATE_INVALID']);
    }
    expect((await s.payment(p)).refundedAmount).toBe(1000);
  });

  test('the model itself refuses edits, re-decisions, saves and deletes', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 1000)).body.refund;
    await runUnscoped(async () => {
      await expect(Refund.updateOne({ _id: r.id }, { $set: { amount: 1 } }, { unscoped: true })).rejects.toThrow(/requested/);
      await expect(Refund.updateOne({ _id: r.id, status: 'requested' }, { $set: { amount: 1 } }, { unscoped: true })).rejects.toThrow(/immutable/);
      await expect(Refund.updateOne({ _id: r.id, status: 'requested' }, { $set: { paymentId: r.orderId } }, { unscoped: true })).rejects.toThrow(/immutable/);
      await expect(Refund.deleteOne({ _id: r.id }, { unscoped: true })).rejects.toThrow(/cannot be deleted/);
      await expect(Refund.deleteMany({}, { unscoped: true })).rejects.toThrow(/cannot be deleted/);
      await expect(Refund.findOneAndDelete({ _id: r.id }, { unscoped: true })).rejects.toThrow(/cannot be deleted/);
      const doc = await Refund.findById(r.id, null, { unscoped: true });
      doc.note = 'edited';
      await expect(doc.save()).rejects.toThrow(/append-only/);
    });
    expect((await s.refund(r.id)).amount).toBe(1000);
  });
});

describe('the cap holds under pressure', () => {
  test('two refunds that together exceed the payment: the second approval is refused and rolls back', async () => {
    const s = await setup();
    const p = await s.paid(); // 17250
    const a = (await s.ask(p, 10000)).body.refund;
    const b = (await s.ask(p, 10000)).body.refund; // each fits alone
    expect((await s.approve(a.id)).status).toBe(200);
    const res = await s.approve(b.id);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'OVER_REFUND', details: { remaining: 7250 } });
    expect((await s.refund(b.id)).status).toBe('requested');
    expect((await s.payment(p)).refundedAmount).toBe(10000);
    expect(await s.audits('refund.approve')).toHaveLength(1);
  });

  test('approving the same refund twice at once moves the money once', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 6000)).body.refund;
    const results = await Promise.all([s.approve(r.id), s.approve(r.id), s.approve(r.id, s.w.owner.id)]);
    expect(results.filter((x) => x.status === 200)).toHaveLength(1);
    for (const x of results.filter((x) => x.status !== 200)) expect(x.body.error.code).toBe('REFUND_STATE_INVALID');
    expect((await s.payment(p)).refundedAmount).toBe(6000);
  });

  test('approving and denying the same refund at once: exactly one decision', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 6000)).body.refund;
    const [x, y] = await Promise.all([s.approve(r.id), s.deny(r.id)]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const final = await s.refund(r.id);
    expect((await s.payment(p)).refundedAmount).toBe(final.status === 'approved' ? 6000 : 0);
  });

  test('simultaneous approvals of refunds that together exceed the payment: only what fits goes through', async () => {
    const s = await setup();
    const p = await s.paid(); // 17250
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await s.ask(p, 9000)).body.refund.id); // any one fits, any two do not
    const results = await Promise.all(ids.map((id) => s.approve(id)));
    expect(results.filter((x) => x.status === 200)).toHaveLength(1);
    for (const x of results.filter((x) => x.status !== 200)) expect(x.body.error.code).toBe('OVER_REFUND');
    expect((await s.payment(p)).refundedAmount).toBe(9000);
  });
});

describe('listing', () => {
  test('newest first, filter by status and payment, paginated, and only this restaurant\'s', async () => {
    const s = await setup();
    const other = await setup('beta');
    const p = await s.paid();
    const p2 = await s.paid();
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await s.ask(p, 100 + i)).body.refund.id);
    const lone = (await s.ask(p2, 500)).body.refund.id;
    await s.approve(ids[0]);
    await other.ask(await other.paid(), 100, {}, other.tok.cashier);

    const all = (await api(s.tok.manager, 'get', '/refunds?limit=3')).body;
    expect(all.items.map((x) => x.id)).toEqual([lone, ids[2], ids[1]]);
    expect(all.nextCursor).toBe(ids[1]);
    const rest = (await api(s.tok.manager, 'get', `/refunds?limit=3&cursor=${all.nextCursor}`)).body;
    expect(rest.items.map((x) => x.id)).toEqual([ids[0]]);
    expect(rest.nextCursor).toBeNull();
    expect((await api(s.tok.cashier, 'get', '/refunds?status=approved')).body.items.map((x) => x.id)).toEqual([ids[0]]);
    expect((await api(s.tok.cashier, 'get', `/refunds?status=requested&paymentId=${p2.payment.id}`)).body.items.map((x) => x.id)).toEqual([lone]);
    expect((await api(s.tok.cashier, 'get', '/refunds?status=bogus')).status).toBe(400);
    expect((await api(s.tok.waiter, 'get', '/refunds')).status).toBe(403);
    expect((await api(other.tok.owner, 'get', '/refunds')).body.items).toHaveLength(1);
  });

  test('responses carry no tenant id or internals', async () => {
    const s = await setup();
    const p = await s.paid();
    const r = (await s.ask(p, 100)).body.refund;
    await s.approve(r.id);
    const body = JSON.stringify([(await api(s.tok.cashier, 'get', '/refunds')).body, (await s.ask(p, 100)).body]);
    expect(body).not.toMatch(/restaurantId|__v|pinHash|pin"/);
  });
});

describe('rate limit on decisions', () => {
  afterEach(() => {
    delete process.env.TEST_RATE_LIMIT;
  });

  test('the 11th failed approve/deny from one session is 429; another session is unaffected', async () => {
    process.env.TEST_RATE_LIMIT = '1';
    const s = await setup();
    const missing = 'a'.repeat(24);
    const statuses = [];
    for (let i = 0; i < 11; i++) statuses.push((await s.approve(missing)).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(404));
    expect(statuses[10]).toBe(429);
    expect((await s.deny(missing)).status).toBe(429); // approve and deny share the budget
    expect((await s.approve(missing, s.w.owner.id, PIN, s.tok.manager)).status).toBe(404);
  });
});

describe('the approver list (the "manager PIN" dropdown)', () => {
  test('a cashier sees active owners/managers who have an approval PIN: id, name, role and nothing else', async () => {
    const s = await setup();
    const res = await api(s.tok.cashier, 'get', '/refunds/approvers');
    expect(res.status).toBe(200);
    expect(res.body.items.map((a) => a.role).sort()).toEqual(['manager', 'owner']);
    for (const a of res.body.items) expect(Object.keys(a).sort()).toEqual(['id', 'name', 'role']);
    expect(JSON.stringify(res.body)).not.toMatch(/hash|pin|email|password/i);
  });

  test('someone without an approval PIN, or deactivated, is not offered', async () => {
    const s = await setup();
    await runUnscoped(() => User.updateOne({ _id: s.w.manager.id }, { $unset: { pinHash: 1 } }, { unscoped: true }));
    expect((await api(s.tok.cashier, 'get', '/refunds/approvers')).body.items.map((a) => a.role)).toEqual(['owner']);
    await runUnscoped(() => User.updateOne({ _id: s.w.owner.id }, { isActive: false }, { unscoped: true }));
    expect((await api(s.tok.cashier, 'get', '/refunds/approvers')).body.items).toEqual([]);
  });

  test('another restaurant\'s approvers never appear, and waiters and the kitchen cannot ask', async () => {
    const a = await setup('alpha');
    await setup('beta');
    const ids = (await api(a.tok.cashier, 'get', '/refunds/approvers')).body.items.map((x) => x.id);
    expect(ids.sort()).toEqual([a.w.owner.id, a.w.manager.id].sort());
    expect((await api(a.tok.waiter, 'get', '/refunds/approvers')).status).toBe(403);
    expect((await api(a.tok.kitchen, 'get', '/refunds/approvers')).status).toBe(403);
    expect((await request(app).get('/api/v1/refunds/approvers')).status).toBe(401);
  });
});
