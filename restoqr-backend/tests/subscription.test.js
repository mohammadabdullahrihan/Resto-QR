import request from 'supertest';
import { createApp } from '../src/app.js';
import mongoose from '../src/config/mongoose.js';
import { env } from '../src/config/env.js';
import { startDb, stopDb, clearDb, makeWorld, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD } from './helpers.js';
import { SubscriptionPayment } from '../src/models/SubscriptionPayment.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { SiteOffer } from '../src/models/SiteOffer.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { toTenantSubscriptionPayment, toSuperSubscriptionPayment } from '../src/models/dto.js';
import { groupMonthlyPaisa } from '../src/utils/pricing.js';
import { runUnscoped, runWithTenant } from '../src/utils/tenantContext.js';

// D67: the owner submits a bKash/Nagad TrxID for the monthly fee, the super admin confirms or rejects it by hand.
const app = createApp();
const DAY = 86_400_000;
const FORBIDDEN_KEY = /hash|secret|token|totp|password|^pin|^ip$|actor/i;
const keysDeep = (o, out = []) => {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) (out.push(k), keysDeep(v, out));
  return out;
};
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const PAY_NUMBER = '+8801700000000';

let alpha;
let beta;
let superToken;
let trio; // a group of three locations: { w (the world, signed in at the first one), ids: [first, second, third] }
let five; // a group of five locations
let seq = 0;
const trx = () => `TRX${String(++seq).padStart(7, '0')}`; // 10 chars, A-Z0-9
const body = (over = {}) => ({ method: 'bkash', trxId: trx(), senderNumber: '01712345678', ...over });
const submit = (token, b = body()) => request(app).post('/api/v1/subscription/payments').set(auth(token)).send(b);
const mine = (token) => request(app).get('/api/v1/subscription').set(auth(token));
const list = (qs = '') => request(app).get(`/api/v1/super/subscription-payments${qs}`).set(auth(superToken));
const confirm = (id, token = superToken) => request(app).post(`/api/v1/super/subscription-payments/${id}/confirm`).set(auth(token));
const reject = (id, reason = 'TrxID not found in the statement', token = superToken) =>
  request(app).post(`/api/v1/super/subscription-payments/${id}/reject`).set(auth(token)).send({ reason });
const restaurantOf = (w) => runUnscoped(() => Restaurant.findById(w.restaurant._id).lean());
const auditRows = (action) => runUnscoped(() => AuditLog.find({ action }).sort({ createdAt: 1 }).lean());

// A group is made the way production makes it: the super admin adds outlets to a restaurant (docs/02 "Outlets"); the owner's login stays at the first one.
async function makeGroup(slug, extra) {
  const w = await makeWorld(request, app, slug);
  const ids = [String(w.restaurant._id)];
  for (let i = 2; i < extra + 2; i++) {
    const res = await request(app).post(`/api/v1/super/restaurants/${w.restaurant._id}/outlets`).set(auth(superToken)).send({ name: `${slug}-${i}`, slug: `${slug}-${i}` });
    if (res.status !== 201) throw new Error(`outlet ${slug}-${i} → ${res.status} ${JSON.stringify(res.body)}`);
    ids.push(res.body.restaurant.id);
  }
  return { w, ids };
}
const setStatus = (id, subscriptionStatus) => runUnscoped(() => Restaurant.updateOne({ _id: id }, { $set: { subscriptionStatus } }));
const setPaidUntil = (id, paidUntil) => runUnscoped(() => Restaurant.updateOne({ _id: id }, { $set: { paidUntil } }));
const paidUntilOf = async (id) => (await runUnscoped(() => Restaurant.findById(id).lean())).paidUntil;
const rowOf = (id) => runUnscoped(() => SubscriptionPayment.findById(id).lean());
const startOffer = (offerPaisa = 99_900) => runUnscoped(() => SiteOffer.create({ key: 'main', active: true, regularPaisa: 149_900, offerPaisa, endsAt: new Date(Date.now() + 3 * DAY) }));

beforeAll(async () => {
  await startDb();
  await clearDb();
  alpha = await makeWorld(request, app, 'alpha');
  beta = await makeWorld(request, app, 'beta');
  await makeSuperadmin();
  superToken = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
  trio = await makeGroup('trio', 2);
  five = await makeGroup('five', 4);
}, 120_000);
afterAll(stopDb);

const savedEnv = { pay: env.SUBSCRIPTION_PAY_NUMBER, fee: env.SUBSCRIPTION_FEE_PAISA };
beforeEach(async () => {
  env.SUBSCRIPTION_PAY_NUMBER = PAY_NUMBER;
  env.SUBSCRIPTION_FEE_PAISA = 199_900;
  await mongoose.connection.collection('auditlogs').deleteMany({}); // append-only at the model level: wipe through the raw driver (tests only)
  await runUnscoped(async () => {
    await SubscriptionPayment.deleteMany({});
    await SiteOffer.deleteMany({});
    await Restaurant.updateMany({}, { $set: { paidUntil: null, subscriptionStatus: 'active' } });
  });
});
afterEach(() => {
  env.SUBSCRIPTION_PAY_NUMBER = savedEnv.pay;
  env.SUBSCRIPTION_FEE_PAISA = savedEnv.fee;
});

describe('GET /subscription', () => {
  test('shows the fee, the pay number, the methods and an empty history', async () => {
    const res = await mine(alpha.owner.token);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      plan: 'free',
      subscriptionStatus: 'active',
      paidUntil: null,
      fee: { amountPaisa: 199_900, regularPaisa: 199_900, offer: null },
      payNumber: PAY_NUMBER,
      methods: ['bkash', 'nagad'],
      periodDays: 30,
      payments: [],
    });
  });

  test('payNumber is null when the server has none', async () => {
    env.SUBSCRIPTION_PAY_NUMBER = undefined;
    const res = await mine(alpha.owner.token);
    expect(res.status).toBe(200);
    expect(res.body.payNumber).toBeNull();
  });

  test('the fee follows a running site offer, and the regular price stays the configured fee', async () => {
    const endsAt = new Date(Date.now() + 7 * DAY);
    await runUnscoped(() => SiteOffer.create({ key: 'main', active: true, regularPaisa: 149_900, offerPaisa: 99_900, endsAt }));
    const res = await mine(alpha.owner.token);
    expect(res.body.fee).toMatchObject({ amountPaisa: 99_900, regularPaisa: 199_900, offer: { offerPaisa: 99_900 } });
    expect(new Date(res.body.fee.offer.endsAt).getTime()).toBe(endsAt.getTime());
  });

  test('an offer that has ended or is switched off does not lower the fee', async () => {
    await runUnscoped(() => SiteOffer.create({ key: 'main', active: true, regularPaisa: 149_900, offerPaisa: 99_900, endsAt: new Date(Date.now() - 1000) }));
    expect((await mine(alpha.owner.token)).body.fee).toMatchObject({ amountPaisa: 199_900, offer: null });
  });

  test('the configured fee is used when set', async () => {
    env.SUBSCRIPTION_FEE_PAISA = 250_000;
    expect((await mine(alpha.owner.token)).body.fee).toMatchObject({ amountPaisa: 250_000, regularPaisa: 250_000 });
  });

  test('lists only the newest 20 of the restaurant’s own payments', async () => {
    await runUnscoped(async () => {
      for (let i = 0; i < 22; i++) {
        await SubscriptionPayment.create({ restaurantId: alpha.restaurant._id, method: 'nagad', trxId: trx(), senderNumber: '01712345678', expectedPaisa: 199_900, status: 'rejected', rejectReason: 'x', submittedBy: alpha.owner.id });
      }
    });
    const res = await mine(alpha.owner.token);
    expect(res.body.payments).toHaveLength(20);
  });
});

describe('POST /subscription/payments', () => {
  test('happy path: 201, pending, the server’s amount, audited', async () => {
    const b = body({ trxId: 'ab12cd34ef', senderNumber: '+8801712345678' });
    const res = await submit(alpha.owner.token, b);
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ method: 'bkash', trxId: 'AB12CD34EF', senderNumber: '01712345678', expectedPaisa: 199_900, status: 'pending', rejectReason: null, periodEnd: null });
    const row = await runUnscoped(() => SubscriptionPayment.findById(res.body.payment.id).lean());
    expect(String(row.restaurantId)).toBe(String(alpha.restaurant._id));
    expect(String(row.submittedBy)).toBe(alpha.owner.id);
    const trail = await auditRows('subscription.payment.submit');
    expect(trail).toHaveLength(1);
    expect(String(trail[0].restaurantId)).toBe(String(alpha.restaurant._id));
    expect(String(trail[0].actorId)).toBe(alpha.owner.id);
    expect(String(trail[0].entityId)).toBe(res.body.payment.id);
    expect(trail[0].after).toMatchObject({ trxId: 'AB12CD34EF', expectedPaisa: 199_900 });
  });

  test('shows up in the owner’s history', async () => {
    const created = (await submit(alpha.owner.token)).body.payment;
    expect((await mine(alpha.owner.token)).body.payments.map((p) => p.id)).toEqual([created.id]);
  });

  test('the number is stored as 01XXXXXXXXX whichever way it was typed', async () => {
    for (const [typed, stored] of [['+8801712345678', '01712345678'], ['8801812345678', '01812345678'], ['01912345678', '01912345678'], ['0171 234-5678', '01712345678']]) {
      await runUnscoped(() => SubscriptionPayment.deleteMany({}));
      const res = await submit(alpha.owner.token, body({ senderNumber: typed }));
      expect([typed, res.status, res.body.payment?.senderNumber]).toEqual([typed, 201, stored]);
    }
  });

  test.each([
    ['a TrxID that is too short', { trxId: 'ABC123' }],
    ['a TrxID that is too long', { trxId: 'ABCDEFGH12345' }],
    ['a TrxID with a symbol', { trxId: 'ABCD-12345' }],
    ['a missing TrxID', { trxId: undefined }],
    ['an unknown method', { method: 'cash' }],
    ['card as a method', { method: 'card' }],
    ['a missing method', { method: undefined }],
    ['a landline number', { senderNumber: '0212345678' }],
    ['a number that is too short', { senderNumber: '0171234567' }],
    ['a number with letters', { senderNumber: '01712ABC678' }],
    ['a 012 number', { senderNumber: '01212345678' }],
    ['another country code', { senderNumber: '+9101712345678' }],
    ['a missing number', { senderNumber: undefined }],
  ])('%s → 400 VALIDATION_ERROR and nothing is stored', async (_what, over) => {
    const res = await submit(alpha.owner.token, body(over));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await runUnscoped(() => SubscriptionPayment.countDocuments({}))).toBe(0);
  });

  test('a TrxID is case-insensitive, so the same one in another case is a duplicate', async () => {
    expect((await submit(alpha.owner.token, body({ trxId: 'abcd1234ef' }))).status).toBe(201);
    await runUnscoped(() => SubscriptionPayment.updateOne({}, { $set: { status: 'rejected', rejectReason: 'x' } }));
    const again = await submit(alpha.owner.token, body({ trxId: 'ABCD1234EF' }));
    expect(again.status).toBe(409);
    expect(again.body.error).toMatchObject({ code: 'DUPLICATE', details: { field: 'trxId' } });
  });

  test('a TrxID cannot belong to two restaurants: the second gets DUPLICATE on trxId', async () => {
    expect((await submit(alpha.owner.token, body({ trxId: 'SAMETRX123' }))).status).toBe(201);
    const res = await submit(beta.owner.token, body({ trxId: 'SAMETRX123' }));
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'DUPLICATE', details: { field: 'trxId' } });
    expect(await runUnscoped(() => SubscriptionPayment.countDocuments({}))).toBe(1);
    expect(await auditRows('subscription.payment.submit')).toHaveLength(1); // the failed attempt left no audit row behind
  });

  test('a rejected TrxID cannot be submitted again either', async () => {
    const first = (await submit(alpha.owner.token, body({ trxId: 'REJECTED12' }))).body.payment;
    await reject(first.id);
    const res = await submit(alpha.owner.token, body({ trxId: 'REJECTED12' }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE');
  });

  test('a second submission while one is pending → 409 PAYMENT_PENDING', async () => {
    expect((await submit(alpha.owner.token)).status).toBe(201);
    const res = await submit(alpha.owner.token);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_PENDING');
    expect(await runUnscoped(() => SubscriptionPayment.countDocuments({ restaurantId: alpha.restaurant._id }))).toBe(1);
  });

  test('two simultaneous submissions: exactly one is stored', async () => {
    const results = await Promise.all([submit(alpha.owner.token), submit(alpha.owner.token)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await runUnscoped(() => SubscriptionPayment.countDocuments({ restaurantId: alpha.restaurant._id }))).toBe(1);
  });

  test('another restaurant’s pending payment does not block this one', async () => {
    expect((await submit(alpha.owner.token)).status).toBe(201);
    expect((await submit(beta.owner.token)).status).toBe(201);
  });

  test('after a rejection the owner may submit again', async () => {
    const first = (await submit(alpha.owner.token)).body.payment;
    await reject(first.id);
    expect((await submit(alpha.owner.token)).status).toBe(201);
  });

  test('no pay number configured → 503 PAYMENTS_NOT_CONFIGURED and nothing is stored', async () => {
    env.SUBSCRIPTION_PAY_NUMBER = undefined;
    const res = await submit(alpha.owner.token);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PAYMENTS_NOT_CONFIGURED');
    expect(await runUnscoped(() => SubscriptionPayment.countDocuments({}))).toBe(0);
  });

  test('an amount sent by the client is ignored: expectedPaisa is the server’s fee', async () => {
    const res = await submit(alpha.owner.token, { ...body(), amount: 1, expectedPaisa: 1, amountPaisa: 1, status: 'confirmed', restaurantId: String(beta.restaurant._id) });
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ expectedPaisa: 199_900, status: 'pending' });
    const row = await runUnscoped(() => SubscriptionPayment.findById(res.body.payment.id).lean());
    expect(String(row.restaurantId)).toBe(String(alpha.restaurant._id)); // the tenant comes from the token, not the body
  });

  test('the fee at submit time follows a running site offer', async () => {
    await runUnscoped(() => SiteOffer.create({ key: 'main', active: true, regularPaisa: 149_900, offerPaisa: 99_900, endsAt: new Date(Date.now() + 3 * DAY) }));
    const res = await submit(alpha.owner.token);
    expect(res.body.payment.expectedPaisa).toBe(99_900);
  });
});

describe('roles', () => {
  test.each(['manager', 'cashier', 'waiter', 'kitchen'])('%s cannot read or submit (403)', async (role) => {
    const token = alpha[role].token;
    const got = await mine(token);
    expect(got.status).toBe(403);
    const res = await submit(token);
    expect(res.status).toBe(403);
    expect(await runUnscoped(() => SubscriptionPayment.countDocuments({}))).toBe(0);
  });

  test('the superadmin has no restaurant and cannot use the owner routes', async () => {
    expect((await mine(superToken)).status).toBe(403);
    expect((await submit(superToken)).status).toBe(403);
  });

  test('no token → 401', async () => {
    expect((await request(app).get('/api/v1/subscription')).status).toBe(401);
    expect((await request(app).post('/api/v1/subscription/payments').send(body())).status).toBe(401);
  });

  test.each(['owner', 'manager', 'cashier', 'waiter', 'kitchen'])('%s cannot list, confirm or reject (403)', async (role) => {
    const created = (await submit(alpha.owner.token)).body.payment;
    const token = alpha[role].token;
    expect((await request(app).get('/api/v1/super/subscription-payments').set(auth(token))).status).toBe(403);
    expect((await confirm(created.id, token)).status).toBe(403);
    expect((await reject(created.id, 'no', token)).status).toBe(403);
    expect((await runUnscoped(() => SubscriptionPayment.findById(created.id).lean())).status).toBe('pending');
  });
});

describe('tenant isolation', () => {
  test('restaurant A never sees B’s payments, in the history or by any other route', async () => {
    const a = (await submit(alpha.owner.token, body({ trxId: 'ALPHATRX01' }))).body.payment;
    const b = (await submit(beta.owner.token, body({ trxId: 'BETATRX001' }))).body.payment;
    const seenByA = await mine(alpha.owner.token);
    expect(seenByA.body.payments.map((p) => p.id)).toEqual([a.id]);
    expect(JSON.stringify(seenByA.body)).not.toContain('BETATRX001');
    const seenByB = await mine(beta.owner.token);
    expect(seenByB.body.payments.map((p) => p.id)).toEqual([b.id]);
    expect(JSON.stringify(seenByB.body)).not.toContain('ALPHATRX01');
  });

  test('the model fails closed with no tenant context, and inside A it cannot reach B’s row', async () => {
    const b = (await submit(beta.owner.token)).body.payment;
    await expect(SubscriptionPayment.find()).rejects.toThrow();
    expect(await runWithTenant(alpha.restaurant._id, () => SubscriptionPayment.findById(b.id))).toBeNull();
    expect(await runWithTenant(beta.restaurant._id, () => SubscriptionPayment.findById(b.id))).not.toBeNull();
  });

  test('an unknown or malformed payment id is 404 for the superadmin', async () => {
    expect((await confirm('000000000000000000000001')).status).toBe(404);
    expect((await reject('000000000000000000000001')).status).toBe(404);
    expect((await confirm('not-an-id')).status).toBe(404);
  });
});

describe('GET /super/subscription-payments', () => {
  test('lists across restaurants with the restaurant on each row, oldest pending first, and counts', async () => {
    const a = (await submit(alpha.owner.token)).body.payment;
    const b = (await submit(beta.owner.token)).body.payment;
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.items.map((p) => p.id)).toEqual([a.id, b.id]);
    expect(res.body.items[0].restaurant).toEqual({ id: String(alpha.restaurant._id), name: 'alpha', slug: 'alpha' });
    expect(res.body.items[1].restaurant.slug).toBe('beta');
    expect(res.body.counts).toEqual({ pending: 2, confirmed: 0, rejected: 0 });
    expect(res.body.nextCursor).toBeNull();
  });

  test('filters by status, "all", and restaurant; counts ignore the filter', async () => {
    const a = (await submit(alpha.owner.token)).body.payment;
    const b = (await submit(beta.owner.token)).body.payment;
    await confirm(a.id);
    await reject(b.id);
    expect((await list()).body.items).toEqual([]); // the default is the pending queue
    expect((await list('?status=confirmed')).body.items.map((p) => p.id)).toEqual([a.id]);
    expect((await list('?status=rejected')).body.items.map((p) => p.id)).toEqual([b.id]);
    const all = await list('?status=all');
    expect(all.body.items.map((p) => p.id)).toEqual([b.id, a.id]); // newest first
    expect(all.body.counts).toEqual({ pending: 0, confirmed: 1, rejected: 1 });
    const one = await list(`?status=all&restaurantId=${alpha.restaurant._id}`);
    expect(one.body.items.map((p) => p.id)).toEqual([a.id]);
    expect(one.body.counts).toEqual({ pending: 0, confirmed: 1, rejected: 1 });
  });

  test('pages with a cursor', async () => {
    await runUnscoped(async () => {
      for (let i = 0; i < 3; i++) {
        await SubscriptionPayment.create({ restaurantId: alpha.restaurant._id, method: 'bkash', trxId: trx(), senderNumber: '01712345678', expectedPaisa: 199_900, status: 'rejected', rejectReason: 'x', submittedBy: alpha.owner.id });
      }
    });
    const first = await list('?status=rejected&limit=2');
    expect(first.body.items).toHaveLength(2);
    expect(first.body.nextCursor).toBeTruthy();
    const second = await list(`?status=rejected&limit=2&cursor=${first.body.nextCursor}`);
    expect(second.body.items).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();
    const ids = [...first.body.items, ...second.body.items].map((p) => p.id);
    expect(new Set(ids).size).toBe(3);
  });

  test('a bad filter is a 400', async () => {
    expect((await list('?status=bogus')).status).toBe(400);
    expect((await list('?limit=0')).status).toBe(400);
    expect((await list('?cursor=nope')).status).toBe(400);
  });
});

describe('POST /super/subscription-payments/:id/confirm', () => {
  const pendingOf = async (w) => (await submit(w.owner.token)).body.payment;

  test('a restaurant that never paid: paidUntil is now + 30 days, the payment records the period, the audit row is written', async () => {
    const p = await pendingOf(alpha);
    const before = Date.now();
    const res = await confirm(p.id);
    const after = Date.now();
    expect(res.status).toBe(200);
    expect(res.body.payment).toMatchObject({ id: p.id, status: 'confirmed', restaurant: { slug: 'alpha' } });
    const r = await restaurantOf(alpha);
    expect(r.paidUntil.getTime()).toBeGreaterThanOrEqual(before + 30 * DAY);
    expect(r.paidUntil.getTime()).toBeLessThanOrEqual(after + 30 * DAY);
    const row = await runUnscoped(() => SubscriptionPayment.findById(p.id).lean());
    expect(row.status).toBe('confirmed');
    expect(row.periodEnd.getTime()).toBe(r.paidUntil.getTime());
    expect(row.periodEnd.getTime() - row.periodStart.getTime()).toBe(30 * DAY);
    expect(row.reviewedAt).toBeTruthy();
    const trail = await auditRows('subscription.payment.confirm');
    expect(trail).toHaveLength(1);
    expect(String(trail[0].restaurantId)).toBe(String(alpha.restaurant._id)); // the restaurant's, not null
    expect(String(trail[0].actorId)).not.toBe(alpha.owner.id); // the super admin's id
    expect(String(trail[0].actorId)).toBe(String(row.reviewedBy));
    expect(String(trail[0].entityId)).toBe(p.id);
  });

  test('an expired paidUntil is extended from now, not from the old date', async () => {
    await runUnscoped(() => Restaurant.updateOne({ _id: alpha.restaurant._id }, { $set: { paidUntil: new Date(Date.now() - 10 * DAY) } }));
    const p = await pendingOf(alpha);
    const before = Date.now();
    await confirm(p.id);
    const r = await restaurantOf(alpha);
    expect(r.paidUntil.getTime()).toBeGreaterThanOrEqual(before + 30 * DAY);
    expect(r.paidUntil.getTime()).toBeLessThanOrEqual(Date.now() + 30 * DAY);
  });

  test('a paidUntil still in the future is extended from that date, so paid days are not lost', async () => {
    const running = new Date(Date.now() + 10 * DAY);
    await runUnscoped(() => Restaurant.updateOne({ _id: alpha.restaurant._id }, { $set: { paidUntil: running } }));
    const p = await pendingOf(alpha);
    await confirm(p.id);
    const r = await restaurantOf(alpha);
    expect(r.paidUntil.getTime()).toBe(running.getTime() + 30 * DAY);
    const row = await runUnscoped(() => SubscriptionPayment.findById(p.id).lean());
    expect(row.periodStart.getTime()).toBe(running.getTime());
  });

  test('past_due becomes active', async () => {
    await runUnscoped(() => Restaurant.updateOne({ _id: alpha.restaurant._id }, { $set: { subscriptionStatus: 'past_due' } }));
    await confirm((await pendingOf(alpha)).id);
    expect((await restaurantOf(alpha)).subscriptionStatus).toBe('active');
  });

  test('a suspended restaurant stays suspended, but still gets its paid days', async () => {
    const p = await pendingOf(alpha);
    await runUnscoped(() => Restaurant.updateOne({ _id: alpha.restaurant._id }, { $set: { subscriptionStatus: 'suspended' } }));
    expect((await confirm(p.id)).status).toBe(200);
    const r = await restaurantOf(alpha);
    expect(r.subscriptionStatus).toBe('suspended');
    expect(r.paidUntil).toBeTruthy();
  });

  test('confirming one restaurant leaves the other untouched', async () => {
    const a = await pendingOf(alpha);
    await pendingOf(beta);
    await confirm(a.id);
    expect((await restaurantOf(beta)).paidUntil).toBeNull();
  });

  test('double confirm → 409 PAYMENT_STATE_INVALID, no second extension, one audit row', async () => {
    const p = await pendingOf(alpha);
    expect((await confirm(p.id)).status).toBe(200);
    const paidUntil = (await restaurantOf(alpha)).paidUntil.getTime();
    const again = await confirm(p.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('PAYMENT_STATE_INVALID');
    expect((await restaurantOf(alpha)).paidUntil.getTime()).toBe(paidUntil);
    expect(await auditRows('subscription.payment.confirm')).toHaveLength(1);
  });

  test('two simultaneous confirms: one wins, the restaurant is extended once', async () => {
    const p = await pendingOf(alpha);
    const results = await Promise.all([confirm(p.id), confirm(p.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const r = await restaurantOf(alpha);
    expect(r.paidUntil.getTime()).toBeLessThanOrEqual(Date.now() + 30 * DAY);
    expect(await auditRows('subscription.payment.confirm')).toHaveLength(1);
  });

  test('a rejected payment cannot be confirmed', async () => {
    const p = await pendingOf(alpha);
    await reject(p.id);
    const res = await confirm(p.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_STATE_INVALID');
    expect((await restaurantOf(alpha)).paidUntil).toBeNull();
  });

  test('the owner then sees the new paidUntil and the confirmed payment, and may pay again', async () => {
    const p = await pendingOf(alpha);
    await confirm(p.id);
    const res = await mine(alpha.owner.token);
    expect(res.body.paidUntil).toBeTruthy();
    expect(res.body.payments[0]).toMatchObject({ id: p.id, status: 'confirmed' });
    expect(res.body.payments[0].periodEnd).toBeTruthy();
    expect((await submit(alpha.owner.token)).status).toBe(201);
  });
});

describe('POST /super/subscription-payments/:id/reject', () => {
  test('pending → rejected with the reason, audited, the restaurant is not extended', async () => {
    const p = (await submit(alpha.owner.token)).body.payment;
    const res = await reject(p.id, 'We did not receive this TrxID');
    expect(res.status).toBe(200);
    expect(res.body.payment).toMatchObject({ id: p.id, status: 'rejected', rejectReason: 'We did not receive this TrxID' });
    expect((await restaurantOf(alpha)).paidUntil).toBeNull();
    const trail = await auditRows('subscription.payment.reject');
    expect(trail).toHaveLength(1);
    expect(String(trail[0].restaurantId)).toBe(String(alpha.restaurant._id));
    expect(trail[0].after.reason).toBe('We did not receive this TrxID');
    const owner = await mine(alpha.owner.token);
    expect(owner.body.payments[0]).toMatchObject({ status: 'rejected', rejectReason: 'We did not receive this TrxID' });
  });

  test.each([['an empty reason', ''], ['a blank reason', '   '], ['a 201 character reason', 'x'.repeat(201)]])('%s → 400', async (_what, reason) => {
    const p = (await submit(alpha.owner.token)).body.payment;
    const res = await reject(p.id, reason);
    expect(res.status).toBe(400);
    expect((await runUnscoped(() => SubscriptionPayment.findById(p.id).lean())).status).toBe('pending');
  });

  test('a 200 character reason is accepted', async () => {
    const p = (await submit(alpha.owner.token)).body.payment;
    expect((await reject(p.id, 'x'.repeat(200))).status).toBe(200);
  });

  test('a missing reason is a 400, an extra field is refused', async () => {
    const p = (await submit(alpha.owner.token)).body.payment;
    expect((await request(app).post(`/api/v1/super/subscription-payments/${p.id}/reject`).set(auth(superToken)).send({})).status).toBe(400);
    expect((await request(app).post(`/api/v1/super/subscription-payments/${p.id}/reject`).set(auth(superToken)).send({ reason: 'x', status: 'confirmed' })).status).toBe(400);
  });

  test('an already decided payment → 409 PAYMENT_STATE_INVALID', async () => {
    const p = (await submit(alpha.owner.token)).body.payment;
    await confirm(p.id);
    const res = await reject(p.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_STATE_INVALID');
    expect(await auditRows('subscription.payment.reject')).toHaveLength(0);
  });
});

describe('the response mappers are allowlists', () => {
  test('the owner and super payment views carry no secrets and no internal ids', async () => {
    const p = (await submit(alpha.owner.token)).body.payment;
    await confirm(p.id);
    const ownerView = (await mine(alpha.owner.token)).body;
    const superView = (await list('?status=all')).body;
    for (const doc of [ownerView, superView]) expect(keysDeep(doc).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
    expect(Object.keys(ownerView.payments[0]).sort()).toEqual(['covers', 'createdAt', 'expectedPaisa', 'id', 'method', 'periodEnd', 'periodStart', 'rejectReason', 'reviewedAt', 'senderNumber', 'status', 'trxId']);
    expect(Object.keys(superView.items[0]).sort()).toEqual(['covers', 'createdAt', 'expectedPaisa', 'id', 'method', 'periodEnd', 'periodStart', 'rejectReason', 'restaurant', 'restaurantId', 'reviewedAt', 'reviewedBy', 'senderNumber', 'status', 'trxId']);
    expect(Object.keys(superView.items[0].restaurant).sort()).toEqual(['id', 'name', 'slug']);
    expect(ownerView.payments[0].covers).toEqual([{ id: String(alpha.restaurant._id), name: 'alpha' }]); // no covers stored: just the payer
    expect(superView.items[0].covers).toEqual([{ id: String(alpha.restaurant._id), name: 'alpha', slug: 'alpha' }]);
  });

  test('toTenantSubscriptionPayment and toSuperSubscriptionPayment drop anything not on the list', async () => {
    const doc = new SubscriptionPayment({ restaurantId: alpha.restaurant._id, method: 'nagad', trxId: 'dto1234567', senderNumber: '01712345678', expectedPaisa: 199_900, submittedBy: alpha.owner.id });
    const plain = { ...doc.toObject(), passwordHash: 'leak', token: 'leak', pinHash: 'leak', secret: 'leak' };
    const restaurant = { _id: alpha.restaurant._id, name: 'alpha', slug: 'alpha', phone: '017', passwordHash: 'leak' };
    for (const dto of [toTenantSubscriptionPayment(plain), toSuperSubscriptionPayment(plain, restaurant)]) {
      expect(JSON.stringify(dto)).not.toContain('leak');
      expect(JSON.stringify(dto)).not.toContain('017"'); // the restaurant's phone is not part of {id, name, slug}
      expect(dto.trxId).toBe('DTO1234567');
      expect(dto).not.toHaveProperty('submittedBy');
    }
    expect(toSuperSubscriptionPayment(plain, null).restaurant).toBeNull();
  });

  test('the restaurant views carry paidUntil', async () => {
    const p = (await submit(alpha.owner.token)).body.payment;
    await confirm(p.id);
    const own = await request(app).get('/api/v1/restaurant').set(auth(alpha.owner.token));
    expect(own.body.restaurant.paidUntil).toBeTruthy();
    const floor = await request(app).get('/api/v1/restaurant').set(auth(alpha.waiter.token));
    expect(floor.body.restaurant).not.toHaveProperty('paidUntil'); // the floor sees no billing data
    const viaSuper = await request(app).get(`/api/v1/super/restaurants/${alpha.restaurant._id}`).set(auth(superToken));
    expect(viaSuper.body.restaurant.paidUntil).toBeTruthy();
  });
});

// ---- D76: group renewal ----------------------------------------------------------------------------------------------------------------------
describe('GET /subscription: outlets and package (D76)', () => {
  test('a stand-alone restaurant: no outlets, no package', async () => {
    const res = await mine(alpha.owner.token);
    expect(res.body.outlets).toEqual([]);
    expect(res.body.package).toBeNull();
  });

  test('a group owner sees every location, the current one flagged, suspended ones included with their status', async () => {
    await setStatus(trio.ids[2], 'suspended');
    await setPaidUntil(trio.ids[1], new Date(Date.now() + 5 * DAY));
    const res = await mine(trio.w.owner.token);
    expect(res.status).toBe(200);
    expect(res.body.outlets.map((o) => o.id)).toEqual(trio.ids);
    expect(res.body.outlets.map((o) => o.current)).toEqual([true, false, false]);
    expect(res.body.outlets.map((o) => o.subscriptionStatus)).toEqual(['active', 'active', 'suspended']);
    expect(res.body.outlets[1].paidUntil).toBeTruthy();
    expect(res.body.outlets[0].paidUntil).toBeNull();
    for (const o of res.body.outlets) expect(Object.keys(o).sort()).toEqual(['current', 'id', 'name', 'paidUntil', 'slug', 'subscriptionStatus']);
    expect(keysDeep(res.body).filter((k) => /groupid/i.test(k))).toEqual([]);
  });

  test('another group or restaurant never shows up in the list', async () => {
    const res = await mine(trio.w.owner.token);
    const all = JSON.stringify(res.body);
    for (const id of [...five.ids, String(alpha.restaurant._id), String(beta.restaurant._id)]) expect(all).not.toContain(id);
  });

  test('fewer than four non-suspended locations: package is null', async () => {
    expect((await mine(trio.w.owner.token)).body.package).toBeNull();
    await setStatus(five.ids[3], 'suspended');
    await setStatus(five.ids[4], 'suspended');
    expect((await mine(five.w.owner.token)).body.package).toBeNull(); // five locations, only three of them can be renewed
  });

  test('four or more: what renewing all of them costs right now, with and without an offer', async () => {
    await setStatus(five.ids[4], 'suspended'); // four renewable locations
    let res = await mine(five.w.owner.token);
    expect(res.body.package).toEqual({ discountPercent: 10, count: 4, totalPaisa: groupMonthlyPaisa(199_900, 4), plainTotalPaisa: 799_600 });
    expect(res.body.package.totalPaisa).toBe(720_000);
    await startOffer(99_900);
    res = await mine(five.w.owner.token);
    expect(res.body.package).toEqual({ discountPercent: 10, count: 4, totalPaisa: 360_000, plainTotalPaisa: 399_600 });
    await setStatus(five.ids[4], 'active');
    expect((await mine(five.w.owner.token)).body.package).toMatchObject({ discountPercent: 10, count: 5, plainTotalPaisa: 499_500 });
  });
});

describe('POST /subscription/payments: group renewal (D76)', () => {
  const idsOf = (g, ...n) => n.map((i) => g.ids[i]);
  const pay = (g, restaurantIds, over = {}) => submit(g.w.owner.token, body({ ...(restaurantIds !== undefined && { restaurantIds }), ...over }));
  const stored = () => runUnscoped(() => SubscriptionPayment.countDocuments({}));

  test('pays for 2 of 3 locations: one payment, one TrxID, fee x 2, the covered locations on the payment, audited with their ids', async () => {
    const res = await pay(trio, idsOf(trio, 0, 1), { trxId: 'GROUPTRX01' });
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ trxId: 'GROUPTRX01', expectedPaisa: 2 * 199_900, status: 'pending' });
    expect(res.body.payment.covers).toEqual([
      { id: trio.ids[0], name: 'trio' },
      { id: trio.ids[1], name: 'trio-2' },
    ]);
    expect(await stored()).toBe(1);
    const row = await rowOf(res.body.payment.id);
    expect(String(row.restaurantId)).toBe(trio.ids[0]); // the restaurant the owner is signed into
    expect(row.coversRestaurantIds.map(String)).toEqual([trio.ids[0], trio.ids[1]]);
    const trail = await auditRows('subscription.payment.submit');
    expect(trail).toHaveLength(1);
    expect(trail[0].after.covers).toEqual([trio.ids[0], trio.ids[1]]);
    expect(trail[0].after.expectedPaisa).toBe(399_800);
  });

  test('the payer does not have to be covered: signed in at the first location, paying for the other two', async () => {
    const res = await pay(trio, idsOf(trio, 1, 2));
    expect(res.status).toBe(201);
    expect(res.body.payment.expectedPaisa).toBe(399_800);
    const row = await rowOf(res.body.payment.id);
    expect(String(row.restaurantId)).toBe(trio.ids[0]);
    expect(row.coversRestaurantIds.map(String)).toEqual([trio.ids[1], trio.ids[2]]);
  });

  test('the amount follows a running offer and is never the client\'s', async () => {
    await startOffer(99_900);
    const res = await pay(trio, idsOf(trio, 0, 1), { expectedPaisa: 1, amount: 1, amountPaisa: 1 });
    expect(res.body.payment.expectedPaisa).toBe(2 * 99_900);
  });

  test('restaurantIds omitted: exactly as before (one location, the plain fee, nothing stored for covers)', async () => {
    const res = await pay(trio, undefined);
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({ expectedPaisa: 199_900 });
    expect(res.body.payment.covers).toEqual([{ id: trio.ids[0], name: 'trio' }]);
    const row = await rowOf(res.body.payment.id);
    expect(row.coversRestaurantIds ?? []).toEqual([]);
  });

  test('naming only the current restaurant is the same as omitting it, also for a stand-alone owner', async () => {
    const own = await pay(trio, [trio.ids[0]]);
    expect(own.status).toBe(201);
    expect(own.body.payment.expectedPaisa).toBe(199_900);
    expect((await rowOf(own.body.payment.id)).coversRestaurantIds ?? []).toEqual([]);
    const solo = await submit(alpha.owner.token, body({ restaurantIds: [String(alpha.restaurant._id)] }));
    expect(solo.status).toBe(201);
    expect(solo.body.payment.expectedPaisa).toBe(199_900);
  });

  test('a stand-alone owner naming another restaurant (a stranger or a group location) gets a plain 404 and nothing is stored', async () => {
    for (const ids of [[String(beta.restaurant._id)], [String(alpha.restaurant._id), String(beta.restaurant._id)], [trio.ids[1]]]) {
      const res = await submit(alpha.owner.token, body({ restaurantIds: ids }));
      expect([ids, res.status, res.body.error?.code]).toEqual([ids, 404, 'NOT_FOUND']);
    }
    expect(await stored()).toBe(0);
  });

  test('a group owner naming a restaurant of another group, a stand-alone one or an unknown one gets 404, even beside valid ids', async () => {
    for (const ids of [[five.ids[1]], [String(beta.restaurant._id)], ['000000000000000000000001'], [trio.ids[0], trio.ids[1], five.ids[0]]]) {
      const res = await pay(trio, ids);
      expect([ids, res.status, res.body.error?.code]).toEqual([ids, 404, 'NOT_FOUND']);
    }
    expect(await stored()).toBe(0);
  });

  test('a suspended location is refused (400, path restaurantIds) and nothing is stored', async () => {
    await setStatus(trio.ids[2], 'suspended');
    const res = await pay(trio, idsOf(trio, 0, 2));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: [{ path: 'restaurantIds' }] });
    expect(await stored()).toBe(0);
    expect((await pay(trio, idsOf(trio, 0, 1))).status).toBe(201); // the active ones are still fine
  });

  test.each([
    ['an empty list', () => []],
    ['a duplicate id', () => [trio.ids[1], trio.ids[1]]],
    ['the same id in another case', () => [trio.ids[1], trio.ids[1].toUpperCase()]],
    ['a malformed id', () => ['nope']],
    ['more than 50 ids', () => Array.from({ length: 51 }, () => String(new mongoose.Types.ObjectId()))],
    ['a string instead of a list', () => trio.ids[1]],
  ])('%s → 400 VALIDATION_ERROR', async (_what, make) => {
    const res = await pay(trio, make());
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await stored()).toBe(0);
  });

  test('a pending payment on a covered location blocks a second payment, as payer or as covered', async () => {
    expect((await pay(trio, idsOf(trio, 0, 1))).status).toBe(201);
    for (const ids of [idsOf(trio, 1, 2), idsOf(trio, 0, 2), undefined]) {
      const res = await pay(trio, ids);
      expect([ids, res.status, res.body.error?.code]).toEqual([ids, 409, 'PAYMENT_PENDING']);
    }
    expect(await stored()).toBe(1);
  });

  test('a pending payment that only COVERS a location (another payer) still blocks it', async () => {
    await runUnscoped(() =>
      SubscriptionPayment.create({ restaurantId: trio.ids[2], method: 'nagad', trxId: trx(), senderNumber: '01712345678', expectedPaisa: 399_800, submittedBy: trio.w.owner.id, coversRestaurantIds: [trio.ids[2], trio.ids[1]] }),
    );
    const res = await pay(trio, idsOf(trio, 0, 1));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PAYMENT_PENDING');
    expect((await pay(trio, idsOf(trio, 0))).status).toBe(201); // the first location alone is free
  });

  test('after a rejection the locations are free again', async () => {
    const first = (await pay(trio, idsOf(trio, 0, 1))).body.payment;
    await reject(first.id);
    expect((await pay(trio, idsOf(trio, 0, 1))).status).toBe(201);
  });

  test('a pending payment of another group or restaurant does not block this group', async () => {
    expect((await submit(alpha.owner.token)).status).toBe(201);
    expect((await pay(five, idsOf(five, 0, 1))).status).toBe(201);
    expect((await pay(trio, idsOf(trio, 0, 1))).status).toBe(201);
  });

  test('the TrxID is still unique on the platform (DUPLICATE on trxId) and a failed attempt leaves nothing behind', async () => {
    expect((await submit(beta.owner.token, body({ trxId: 'SHAREDTRX9' }))).status).toBe(201);
    const res = await pay(trio, idsOf(trio, 0, 1), { trxId: 'SHAREDTRX9' });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'DUPLICATE', details: { field: 'trxId' } });
    expect(await stored()).toBe(1);
    expect(await auditRows('subscription.payment.submit')).toHaveLength(1);
  });

  test('two simultaneous submissions for the same locations: exactly one is stored', async () => {
    const results = await Promise.all([pay(trio, idsOf(trio, 0, 1)), pay(trio, idsOf(trio, 0, 1))]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await stored()).toBe(1);
  });

  test('the history shows the covered locations to the owner', async () => {
    const p = (await pay(trio, idsOf(trio, 0, 1, 2))).body.payment;
    const res = await mine(trio.w.owner.token);
    expect(res.body.payments[0]).toMatchObject({ id: p.id });
    expect(res.body.payments[0].covers.map((c) => c.name)).toEqual(['trio', 'trio-2', 'trio-3']);
  });

  describe('the package price', () => {
    test('all four renewable locations: the discounted price (10% off, to the nearest 100 taka)', async () => {
      await setStatus(five.ids[4], 'suspended');
      const res = await pay(five, idsOf(five, 0, 1, 2, 3));
      expect(res.status).toBe(201);
      expect(res.body.payment.expectedPaisa).toBe(720_000);
      expect(res.body.payment.expectedPaisa).toBe(groupMonthlyPaisa(199_900, 4));
    });

    test('the offer price is discounted too: 4 x 99 900 -> 360 000', async () => {
      await startOffer(99_900);
      await setStatus(five.ids[4], 'suspended');
      expect((await pay(five, idsOf(five, 0, 1, 2, 3))).body.payment.expectedPaisa).toBe(360_000);
    });

    test('all five: 10%, the order of the ids does not matter', async () => {
      const res = await pay(five, [...five.ids].reverse());
      expect(res.body.payment.expectedPaisa).toBe(900_000);
    });

    test('3 of 4 (not all): the plain sum, no discount for a subset', async () => {
      await setStatus(five.ids[4], 'suspended');
      const res = await pay(five, idsOf(five, 0, 1, 2));
      expect(res.body.payment.expectedPaisa).toBe(3 * 199_900);
    });

    test('4 of 5 (not all): the plain sum', async () => {
      expect((await pay(five, idsOf(five, 0, 1, 2, 3))).body.payment.expectedPaisa).toBe(4 * 199_900);
    });

    test('all 3 of a group of three: the plain sum (a package starts at four)', async () => {
      expect((await pay(trio, trio.ids)).body.payment.expectedPaisa).toBe(3 * 199_900);
    });

    test('a suspended location is not part of "all": the other four still get the package', async () => {
      await setStatus(five.ids[2], 'suspended');
      const res = await pay(five, idsOf(five, 0, 1, 3, 4));
      expect(res.status).toBe(201);
      expect(res.body.payment.expectedPaisa).toBe(720_000);
    });

    test('a client-sent amount or discount is ignored', async () => {
      const res = await pay(five, idsOf(five, 0, 1, 2, 3), { expectedPaisa: 1, discountPercent: 90, totalPaisa: 1 });
      expect(res.body.payment.expectedPaisa).toBe(4 * 199_900);
    });
  });
});

describe('confirming a group payment (D76)', () => {
  const pay = async (g, restaurantIds) => (await submit(g.w.owner.token, body({ restaurantIds }))).body.payment;

  test('every covered location is extended from its OWN paidUntil, with one audit row each; the others are untouched', async () => {
    const running = new Date(Date.now() + 10 * DAY);
    await setPaidUntil(trio.ids[1], running);
    const p = await pay(trio, [trio.ids[0], trio.ids[1]]);
    const before = Date.now();
    const res = await confirm(p.id);
    const after = Date.now();
    expect(res.status).toBe(200);
    expect(res.body.payment.covers.map((c) => c.slug)).toEqual(['trio', 'trio-2']);

    const first = await paidUntilOf(trio.ids[0]);
    expect(first.getTime()).toBeGreaterThanOrEqual(before + 30 * DAY);
    expect(first.getTime()).toBeLessThanOrEqual(after + 30 * DAY);
    expect((await paidUntilOf(trio.ids[1])).getTime()).toBe(running.getTime() + 30 * DAY); // paid days are not lost
    expect(await paidUntilOf(trio.ids[2])).toBeNull(); // not covered

    const row = await rowOf(p.id);
    expect(row.status).toBe('confirmed');
    expect(row.periods.map((x) => String(x.restaurantId))).toEqual([trio.ids[0], trio.ids[1]]);
    expect(row.periods[0].periodEnd.getTime()).toBe(first.getTime());
    expect(row.periods[1].periodStart.getTime()).toBe(running.getTime());
    expect(row.periods[1].periodEnd.getTime() - row.periods[1].periodStart.getTime()).toBe(30 * DAY);
    expect(row.periodStart.getTime()).toBe(row.periods[0].periodStart.getTime()); // the top-level period is the payer's
    expect(row.periodEnd.getTime()).toBe(first.getTime());

    const trail = await auditRows('subscription.payment.confirm');
    expect(trail.map((t) => String(t.restaurantId)).sort()).toEqual([trio.ids[0], trio.ids[1]].sort());
    for (const t of trail) expect(String(t.entityId)).toBe(p.id);
    expect(trail.find((t) => String(t.restaurantId) === trio.ids[1]).after.paidUntil.getTime()).toBe(running.getTime() + 30 * DAY);
  });

  test('a payer that is not covered keeps its own paidUntil; the top-level period is the first covered location\'s', async () => {
    const p = await pay(trio, [trio.ids[1], trio.ids[2]]);
    await confirm(p.id);
    expect(await paidUntilOf(trio.ids[0])).toBeNull();
    expect(await paidUntilOf(trio.ids[1])).toBeTruthy();
    expect(await paidUntilOf(trio.ids[2])).toBeTruthy();
    const row = await rowOf(p.id);
    expect(row.periodEnd.getTime()).toBe(row.periods[0].periodEnd.getTime());
    expect(String(row.periods[0].restaurantId)).toBe(trio.ids[1]);
  });

  test('past_due becomes active on each covered location; a location suspended meanwhile stays suspended but still gets its days', async () => {
    await setStatus(trio.ids[0], 'past_due');
    await setStatus(trio.ids[1], 'past_due');
    const p = await pay(trio, [trio.ids[0], trio.ids[1], trio.ids[2]]);
    await setStatus(trio.ids[2], 'suspended');
    expect((await confirm(p.id)).status).toBe(200);
    const states = await Promise.all(trio.ids.map((id) => runUnscoped(() => Restaurant.findById(id).lean())));
    expect(states.map((r) => r.subscriptionStatus)).toEqual(['active', 'active', 'suspended']);
    expect(states.every((r) => r.paidUntil)).toBe(true);
  });

  test('double confirm: 409, no second extension, no extra audit rows', async () => {
    const p = await pay(trio, [trio.ids[0], trio.ids[1]]);
    expect((await confirm(p.id)).status).toBe(200);
    const [a, b] = await Promise.all([paidUntilOf(trio.ids[0]), paidUntilOf(trio.ids[1])]);
    const again = await confirm(p.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('PAYMENT_STATE_INVALID');
    expect((await paidUntilOf(trio.ids[0])).getTime()).toBe(a.getTime());
    expect((await paidUntilOf(trio.ids[1])).getTime()).toBe(b.getTime());
    expect(await auditRows('subscription.payment.confirm')).toHaveLength(2);
  });

  test('rejecting a group payment extends nothing and the locations may be paid again', async () => {
    const p = await pay(trio, [trio.ids[0], trio.ids[1]]);
    const res = await reject(p.id, 'TrxID not found');
    expect(res.status).toBe(200);
    expect(res.body.payment.covers).toHaveLength(2);
    for (const id of trio.ids) expect(await paidUntilOf(id)).toBeNull();
    expect(await auditRows('subscription.payment.confirm')).toHaveLength(0);
    expect((await pay(trio, [trio.ids[0], trio.ids[1]])).id).toBeTruthy();
  });

  test('a restaurant outside the group is never touched, even when it has its own pending payment', async () => {
    const mineAlpha = (await submit(alpha.owner.token)).body.payment;
    const p = await pay(trio, trio.ids);
    await confirm(p.id);
    expect(await paidUntilOf(alpha.restaurant._id)).toBeNull();
    expect(await paidUntilOf(beta.restaurant._id)).toBeNull();
    for (const id of five.ids) expect(await paidUntilOf(id)).toBeNull();
    expect((await rowOf(mineAlpha.id)).status).toBe('pending');
    const audited = (await auditRows('subscription.payment.confirm')).map((t) => String(t.restaurantId));
    expect(audited.sort()).toEqual([...trio.ids].sort());
  });

  test('the super admin list shows the covered locations with their slugs, and the owner of another group never sees the payment', async () => {
    const p = await pay(trio, [trio.ids[0], trio.ids[2]]);
    const res = await list();
    const item = res.body.items.find((i) => i.id === p.id);
    expect(item.covers).toEqual([
      { id: trio.ids[0], name: 'trio', slug: 'trio' },
      { id: trio.ids[2], name: 'trio-3', slug: 'trio-3' },
    ]);
    expect(item.restaurant.slug).toBe('trio');
    const other = await mine(five.w.owner.token);
    expect(other.body.payments).toEqual([]);
    expect(JSON.stringify(other.body)).not.toContain(p.id);
  });

  test('a plain payment (no restaurantIds) is stored with one period and extends only its payer', async () => {
    const p = (await submit(trio.w.owner.token)).body.payment;
    await confirm(p.id);
    const row = await rowOf(p.id);
    expect(row.periods).toHaveLength(1);
    expect(String(row.periods[0].restaurantId)).toBe(trio.ids[0]);
    expect(await paidUntilOf(trio.ids[1])).toBeNull();
    expect(await auditRows('subscription.payment.confirm')).toHaveLength(1);
  });
});
