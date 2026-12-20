import crypto from 'node:crypto';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { closeIdleSessions } from '../src/jobs/closeIdleSessions.js';
import { Table } from '../src/models/Table.js';
import { signTableToken, verifyTableToken } from '../src/modules/auth/tokens.js';
import { runUnscoped, runWithTenant } from '../src/utils/tenantContext.js';
import { createOrder } from '../src/modules/orders/createOrder.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { createFlow } from './flowHelpers.js';

// A customer's table token (4 h) must stop working for WRITES once the table's session was closed (paid or swept as
// idle): the next party at the same table must not order with the previous party's token. Reads stay open so the old
// party can still watch its own order turn "paid". Mechanism: Table.guestEpoch (ms of the last close) vs the token's `ge`.
const app = createApp();
let f;

beforeAll(async () => {
  await startDb();
  await clearDb();
  f = await createFlow(app, 'epoch');
}, 120_000);
afterAll(stopDb);

const entryUrl = (t) => `/api/v1/public/r/epoch/t/${t.qrToken}`;
const epochOf = async (t) => (await runUnscoped(() => Table.findById(t.id))).guestEpoch;
const side = () => [{ menuItemId: f.items.side.id, qty: 1 }];
const read = (token, orderId) => request(app).get(`/api/v1/public/orders/${orderId}`).set(bearer(token));
const cancel = (token, orderId) => request(app).post(`/api/v1/public/orders/${orderId}/cancel`).set(bearer(token));
const callWaiter = (token) => request(app).post('/api/v1/public/calls').set(bearer(token)).send({ type: 'waiter' });
const hoursFromNow = (h) => new Date(Date.now() + h * 3_600_000);
const stale = (res) => [res.status, res.body.error?.code];

describe('token claim', () => {
  test('signTableToken carries ge (default 0) and verifyTableToken treats a missing ge as 0', () => {
    const base = { restaurantId: '64b7f0c2a1b2c3d4e5f60718', tableId: '64b7f0c2a1b2c3d4e5f60719' };
    expect(verifyTableToken(signTableToken(base)).ge).toBe(0);
    expect(verifyTableToken(signTableToken({ ...base, ge: 1234567890123 })).ge).toBe(1234567890123);
    const legacy = jwt.sign({ typ: 'table', ...base, rot: 0 }, env.JWT_TABLE_SECRET, { expiresIn: '4h' }); // issued before `ge` existed
    expect(verifyTableToken(legacy).ge).toBe(0);
    const junk = jwt.sign({ typ: 'table', ...base, rot: 0, ge: 'soon' }, env.JWT_TABLE_SECRET, { expiresIn: '4h' });
    expect(() => verifyTableToken(junk)).toThrow();
  });

  test('a new table starts at guestEpoch 0 and a token issued by the QR scan carries it', async () => {
    const t = await f.newTable('fresh');
    expect(await epochOf(t)).toBe(0);
    expect(verifyTableToken(await f.guestToken(t)).ge).toBe(0);
  });
});

describe('after the table was paid', () => {
  test('the old token still reads its own order, but ordering, cancelling and calling are 401 TABLE_TOKEN_INVALID', async () => {
    const t = await f.newTable('paid');
    const o = await f.orderIn('paid', { table: t });
    expect(await epochOf(t)).toBeGreaterThan(0);

    const seen = await read(o.guest, o.orderId);
    expect(seen.status).toBe(200);
    expect(seen.body.order.status).toBe('paid');

    expect(stale(await f.placeAs(o.guest, side()))).toEqual([401, 'TABLE_TOKEN_INVALID']);
    expect(stale(await cancel(o.guest, o.orderId))).toEqual([401, 'TABLE_TOKEN_INVALID']);
    expect(stale(await callWaiter(o.guest))).toEqual([401, 'TABLE_TOKEN_INVALID']);
    expect(await f.session(t.id)).toBeUndefined(); // the refused order opened nothing
    expect((await f.getOrder(o.orderId)).status).toBe('paid');
  });

  test('scanning the QR again returns a NEW token (not null, not the old one) that can order; the old one stays read-only', async () => {
    const t = await f.newTable('rescan');
    const o = await f.orderIn('paid', { table: t });

    const scan = await request(app).get(entryUrl(t)).set(bearer(o.guest)); // the scanner still holds the old token
    expect(scan.status).toBe(200);
    expect(scan.body.sessionToken).toBeTruthy();
    expect(scan.body.sessionToken).not.toBe(o.guest);
    expect(verifyTableToken(scan.body.sessionToken).ge).toBe(await epochOf(t));

    const next = await f.placeAs(scan.body.sessionToken, side());
    expect(next.status).toBe(201);
    expect((await read(o.guest, o.orderId)).status).toBe(200);
    expect(stale(await f.placeAs(o.guest, side()))).toEqual([401, 'TABLE_TOKEN_INVALID']);

    // And a holder of the NEW token is not re-issued one on the next scan.
    const again = await request(app).get(entryUrl(t)).set(bearer(scan.body.sessionToken));
    expect(again.body.sessionToken).toBeNull();
  });

  test('the new party cannot be touched by the old: the old token cannot cancel the new party’s order either', async () => {
    const t = await f.newTable('party');
    const first = await f.orderIn('paid', { table: t });
    const second = await f.place(t); // new scan, new token, new order
    expect(second.guest).not.toBe(first.guest);
    expect(stale(await cancel(first.guest, second.order.id))).toEqual([401, 'TABLE_TOKEN_INVALID']);
    expect((await f.getOrder(second.order.id)).status).toBe('placed');
    expect((await cancel(second.guest, second.order.id)).status).toBe(200);
  });

  test('a token issued BEFORE this feature (no ge claim) works while the table has never been closed, and goes stale at the first close', async () => {
    const legacyFor = (t) => jwt.sign({ typ: 'table', restaurantId: String(f.w.restaurant._id), tableId: t.id, rot: 0 }, env.JWT_TABLE_SECRET, { expiresIn: '4h' });
    const open = await f.newTable('legacy-open');
    const legacyOpen = legacyFor(open);
    expect((await f.placeAs(legacyOpen, side())).status).toBe(201);
    expect((await callWaiter(legacyOpen)).status).toBe(201);

    const closed = await f.newTable('legacy-closed');
    const legacyClosed = legacyFor(closed);
    await f.orderIn('paid', { table: closed }); // someone else's party pays: the table's session closes
    expect(await epochOf(closed)).toBeGreaterThan(0);
    expect(stale(await f.placeAs(legacyClosed, side()))).toEqual([401, 'TABLE_TOKEN_INVALID']);
    expect((await read(legacyClosed, crypto.randomUUID().replace(/-/g, '').slice(0, 24))).status).toBe(404); // reads still authenticate
  });
});

describe('what does NOT close the token', () => {
  test('a partial payment that leaves another order open keeps the party’s token valid', async () => {
    const t = await f.newTable('partial');
    const a = await f.orderIn('served', { table: t });
    const b = await f.orderIn('served', { table: t });
    expect(b.sessionId).toBe(a.sessionId);
    await f.bill(a.sessionId);
    f.ok(await f.payCash(a.sessionId, [a.orderId], a.total), 201);
    expect(await f.session(t.id)).toBeTruthy(); // b is still owed
    expect(await epochOf(t)).toBe(0);
    expect((await f.placeAs(a.guest, side())).status).toBe(201);
    expect((await callWaiter(a.guest)).status).toBe(201);
  });

  test('another table’s payment does not affect this table’s token', async () => {
    const t1 = await f.newTable('one');
    const t2 = await f.newTable('two');
    const guest2 = await f.guestToken(t2);
    await f.orderIn('paid', { table: t1 });
    expect((await f.placeAs(guest2, side())).status).toBe(201);
  });
});

describe('the idle sweep', () => {
  test('closing an abandoned session bumps the table’s epoch: the old token is read-only afterwards', async () => {
    const t = await f.newTable('idle');
    const dead = await f.orderIn('rejected', { table: t }); // only a dead order: nothing left to pay, so the sweep may close it
    const swept = await closeIdleSessions({ now: hoursFromNow(13) });
    expect(swept.closed).toBeGreaterThanOrEqual(1);
    expect(await f.session(t.id)).toBeUndefined();
    expect(await epochOf(t)).toBeGreaterThan(0);

    expect((await read(dead.guest, dead.orderId)).status).toBe(200);
    expect(stale(await f.placeAs(dead.guest, side()))).toEqual([401, 'TABLE_TOKEN_INVALID']);
    const rescanned = await f.guestToken(t);
    expect((await f.placeAs(rescanned, side())).status).toBe(201);
  });

  test('a session the sweep leaves open (still has work) does not bump the epoch', async () => {
    const t = await f.newTable('busy');
    const o = await f.orderIn('served', { table: t });
    await closeIdleSessions({ now: hoursFromNow(48) });
    expect(await epochOf(t)).toBe(0);
    expect((await f.placeAs(o.guest, side())).status).toBe(201);
  });
});

describe('parties cannot read each other’s orders (security audit M1)', () => {
  test('the previous party’s token cannot read the next party’s order, and the new token cannot read the previous party’s', async () => {
    const t = await f.newTable('swap');
    const first = await f.orderIn('paid', { table: t });
    const second = await f.place(t);
    expect((await read(first.guest, second.order.id)).status).toBe(404); // old party, new party's order
    expect((await read(second.guest, first.orderId)).status).toBe(404); // new party, old party's order
    expect((await read(first.guest, first.orderId)).status).toBe(200); // own orders still readable
    expect((await read(second.guest, second.order.id)).status).toBe(200);
  });

  test('an order request that was already in flight when the bill was paid is refused inside createOrder, not attached to the next party', async () => {
    const t = await f.newTable('inflight');
    const first = await f.orderIn('paid', { table: t });
    const epoch = await epochOf(t);
    expect(epoch).toBeGreaterThan(0);
    // What the route does after requireFreshTable passed with the OLD token (ge = 0): the epoch moved meanwhile.
    const err = await runWithTenant(f.w.restaurant._id, () =>
      createOrder({ source: 'qr', tableId: t.id, items: side(), clientOrderId: crypto.randomUUID(), guestEpoch: 0 }),
    ).then(() => null, (e) => e);
    expect(err).toMatchObject({ status: 401, code: 'TABLE_TOKEN_INVALID' });
    expect(await f.session(t.id)).toBeUndefined();
    expect(first.guest).toBeTruthy();
  });
});

describe('isolation', () => {
  test('a stale or fresh token of one table can never read another table’s order (404, as before)', async () => {
    const a = await f.newTable('iso-a');
    const b = await f.newTable('iso-b');
    const paidA = await f.orderIn('paid', { table: a });
    const placedB = await f.place(b);
    expect((await read(paidA.guest, placedB.order.id)).status).toBe(404); // stale token, other table
    const freshA = await f.guestToken(a);
    expect((await read(freshA, placedB.order.id)).status).toBe(404); // fresh token, other table
    expect((await read(placedB.guest, placedB.order.id)).status).toBe(200);
  });

  test('a forged ge cannot make a stale token fresh: the epoch is compared with the database, and the signature covers it', async () => {
    const t = await f.newTable('forge');
    const o = await f.orderIn('paid', { table: t });
    const forged = jwt.sign({ ...verifyTableToken(o.guest), ge: await epochOf(t) }, 'not-the-secret');
    expect((await f.placeAs(forged, side())).status).toBe(401);
    const honest = signTableToken({ restaurantId: f.w.restaurant._id, tableId: t.id, rot: 0, ge: await epochOf(t) });
    expect((await f.placeAs(honest, [{ menuItemId: f.items.side.id, qty: 1 }], crypto.randomUUID())).status).toBe(201);
  });
});
