import request from 'supertest';
import mongoose from '../src/config/mongoose.js';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { dhakaDate } from '../src/utils/time.js';

const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const api = (t, path) => request(app).get(`/api/v1${path}`).set(bearer(t));
const oid = () => new mongoose.Types.ObjectId();
const at = (iso) => new Date(iso);

// Fixtures go in through the raw driver so `paidAt` / `decidedAt` can sit exactly on a midnight.
const KHICHURI = oid();
const BORHANI = oid();
let seq = 0;
const order = (restaurantId, paidAt, { sub, vat, svc, items, status = 'paid' }) => ({
  restaurantId,
  orderDate: '2026-12-01',
  orderNo: ++seq, // the (restaurant, day, number) triple is unique
  source: 'qr',
  status,
  paidAt: paidAt ? at(paidAt) : undefined,
  subtotal: sub,
  vat,
  serviceCharge: svc,
  discount: 0,
  total: sub + vat + svc,
  items,
});
const line = (menuItemId, name, qty, unit) => ({ _id: oid(), menuItemId, nameSnapshot: name, qty, unitPrice: unit, lineTotal: qty * unit });
const refund = (restaurantId, status, decidedAt, amount) => ({ restaurantId, status, decidedAt: decidedAt ? at(decidedAt) : undefined, amount, paymentId: oid(), orderId: oid() });
const put = (name, docs) => mongoose.connection.collection(name).insertMany(docs);

async function fixture() {
  const w = await makeWorld(request, app, 'alpha');
  const other = await makeWorld(request, app, 'beta');
  const r = w.restaurant._id;
  const x = other.restaurant._id;
  const o1 = order(r, '2026-12-18T17:59:59.999Z', { sub: 15000, vat: 750, svc: 1500, items: [line(KHICHURI, 'খিচুড়ি', 1, 15000)] }); // Dec 18, 23:59:59.999 Dhaka
  const o2 = order(r, '2026-12-18T18:00:00.000Z', { sub: 30000, vat: 1500, svc: 3000, items: [line(KHICHURI, 'খিচুড়ি স্পেশাল', 2, 15000)] }); // Dec 19, 00:00:00.000
  const o3 = order(r, '2026-12-17T17:59:59.999Z', { sub: 99999, vat: 0, svc: 0, items: [line(KHICHURI, 'খিচুড়ি', 9, 11111)] }); // Dec 17: before the range
  const o4 = order(r, '2026-12-19T17:59:59.999Z', { sub: 9000, vat: 450, svc: 900, items: [line(BORHANI, 'বোরহানি', 3, 3000)] }); // Dec 19, 23:59:59.999
  const o5 = order(r, '2026-12-19T18:00:00.000Z', { sub: 77777, vat: 0, svc: 0, items: [line(BORHANI, 'বোরহানি', 7, 11111)] }); // Dec 20: after the range
  const unpaid = order(r, null, { sub: 5000, vat: 0, svc: 0, status: 'served', items: [line(BORHANI, 'বোরহানি', 1, 5000)] });
  const cancelled = order(r, '2026-12-19T05:00:00.000Z', { sub: 5000, vat: 0, svc: 0, status: 'cancelled', items: [line(BORHANI, 'বোরহানি', 1, 5000)] });
  const foreign = order(x, '2026-12-19T05:00:00.000Z', { sub: 88888, vat: 0, svc: 0, items: [line(BORHANI, 'বোরহানি', 8, 11111)] });
  await put('orders', [o1, o2, o3, o4, o5, unpaid, cancelled, foreign]);
  await put('refunds', [
    refund(r, 'approved', '2026-12-19T05:00:00.000Z', 5000),
    refund(r, 'approved', '2026-12-18T18:00:00.000Z', 1000), // Dec 19, 00:00:00.000 Dhaka
    refund(r, 'approved', '2026-12-18T17:59:59.999Z', 400), // Dec 18, 23:59:59.999
    refund(r, 'approved', '2026-12-17T10:00:00.000Z', 7777), // before the range
    refund(r, 'requested', null, 3000),
    refund(r, 'denied', '2026-12-19T05:00:00.000Z', 4000),
    refund(x, 'approved', '2026-12-19T05:00:00.000Z', 9999),
  ]);
  await put('payments', [
    { restaurantId: r, idempotencyKey: 'fixture-pay-0001', paidAt: at('2026-12-18T17:59:59.999Z') },
    { restaurantId: r, idempotencyKey: 'fixture-pay-0002', paidAt: at('2026-12-19T10:00:00.000Z') },
    { restaurantId: r, idempotencyKey: 'fixture-pay-0003', paidAt: at('2026-12-20T10:00:00.000Z') }, // after
    { restaurantId: x, idempotencyKey: 'fixture-pay-0004', paidAt: at('2026-12-19T10:00:00.000Z') },
  ]);
  return { w, other, tok: { owner: w.owner.token, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token } };
}

describe('GET /reports/sales', () => {
  test('adds up what was paid in the range, subtracts approved refunds, and buckets by Dhaka day', async () => {
    const { tok } = await fixture();
    const res = await api(tok.owner, '/reports/sales?from=2026-12-18&to=2026-12-19');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      from: '2026-12-18',
      to: '2026-12-19',
      orders: 3, // o1, o2, o4: not the Dec 17 / Dec 20 ones, the unpaid or the cancelled one
      payments: 2,
      subtotal: 54000,
      vat: 2700,
      serviceCharge: 5400,
      gross: 62100,
      refunds: 6400, // 5000 + 1000 + 400: approved only, in range only
      refundCount: 3,
      net: 62100 - 6400,
    });
    expect(res.body.byDay).toEqual([
      { date: '2026-12-18', orders: 1, subtotal: 15000, vat: 750, serviceCharge: 1500, gross: 17250, refunds: 400, refundCount: 1, net: 16850 },
      { date: '2026-12-19', orders: 2, subtotal: 39000, vat: 1950, serviceCharge: 3900, gross: 44850, refunds: 6000, refundCount: 2, net: 38850 },
    ]);
  });

  test('the midnight boundary belongs to the new day: 17:59:59.999Z is still the 18th, 18:00:00Z is the 19th', async () => {
    const { tok } = await fixture();
    const first = (await api(tok.manager, '/reports/sales?from=2026-12-18&to=2026-12-18')).body;
    expect([first.orders, first.gross, first.refunds]).toEqual([1, 17250, 400]);
    const second = (await api(tok.manager, '/reports/sales?from=2026-12-19&to=2026-12-19')).body;
    expect([second.orders, second.gross, second.refunds]).toEqual([2, 44850, 6000]);
    const before = (await api(tok.manager, '/reports/sales?from=2026-12-17&to=2026-12-17')).body;
    expect([before.orders, before.gross, before.refunds]).toEqual([1, 99999, 7777]);
  });

  test('a refund is the day it was approved, even for an older sale, so net can dip below zero', async () => {
    const { tok } = await fixture();
    const res = (await api(tok.owner, '/reports/sales?from=2026-12-16&to=2026-12-16')).body;
    expect(res).toMatchObject({ orders: 0, gross: 0, refunds: 0, net: 0 });
    const day17 = (await api(tok.owner, '/reports/sales?from=2026-12-17&to=2026-12-17')).body;
    expect(day17.net).toBe(99999 - 7777);
  });

  test('every day of the range is present, quiet ones as zeros; an empty range is all zeros', async () => {
    const { tok } = await fixture();
    const res = (await api(tok.owner, '/reports/sales?from=2026-11-01&to=2026-11-03')).body;
    expect(res.byDay.map((d) => d.date)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
    expect(res).toMatchObject({ orders: 0, payments: 0, gross: 0, refunds: 0, net: 0, vat: 0, serviceCharge: 0 });
    expect(res.byDay.every((d) => d.orders === 0 && d.net === 0)).toBe(true);
  });

  test('another restaurant\'s orders, refunds and payments never count', async () => {
    const { tok, other } = await fixture();
    const mine = (await api(tok.owner, '/reports/sales?from=2026-12-19&to=2026-12-19')).body;
    expect(mine.gross).toBe(44850); // not 44850 + 88888
    const theirs = (await api(other.owner.token, '/reports/sales?from=2026-12-19&to=2026-12-19')).body;
    expect(theirs).toMatchObject({ orders: 1, gross: 88888, refunds: 9999, payments: 1 });
  });

  test('defaults to today; a single bound is that one day', async () => {
    const { tok } = await fixture();
    const today = dhakaDate();
    const res = (await api(tok.owner, '/reports/sales')).body;
    expect([res.from, res.to, res.byDay.length]).toEqual([today, today, 1]);
    const one = (await api(tok.owner, '/reports/sales?from=2026-12-19')).body;
    expect([one.from, one.to]).toEqual(['2026-12-19', '2026-12-19']);
    const upTo = (await api(tok.owner, '/reports/sales?to=2026-12-18')).body;
    expect([upTo.from, upTo.to, upTo.orders]).toEqual(['2026-12-18', '2026-12-18', 1]);
  });

  test('range limits: at most 366 days, never backwards, only real days', async () => {
    const { tok } = await fixture();
    expect((await api(tok.owner, '/reports/sales?from=2025-12-31&to=2026-12-31')).status).toBe(200); // exactly 366 days
    for (const q of ['from=2025-12-30&to=2026-12-31', 'from=2026-12-19&to=2026-12-18', 'from=2026-02-30', 'from=19-12-2026', 'to=tomorrow', 'from=2026-12-1']) {
      const res = await api(tok.owner, `/reports/sales?${q}`);
      expect([q, res.status, res.body.error?.code]).toEqual([q, 400, 'VALIDATION_ERROR']);
    }
  });

  test('only owner and manager may read reports', async () => {
    const { tok } = await fixture();
    for (const t of [tok.owner, tok.manager]) expect((await api(t, '/reports/sales?from=2026-12-19')).status).toBe(200);
    for (const t of [tok.cashier, tok.waiter, tok.kitchen]) {
      expect((await api(t, '/reports/sales')).status).toBe(403);
      expect((await api(t, '/reports/top-items')).status).toBe(403);
    }
    expect((await request(app).get('/api/v1/reports/sales')).status).toBe(401);
  });
});

describe('GET /reports/top-items', () => {
  test('ranks by units sold, then revenue; the name is the latest one used; only paid orders in the range count', async () => {
    const { tok } = await fixture();
    const res = await api(tok.owner, '/reports/top-items?from=2026-12-18&to=2026-12-19');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      from: '2026-12-18',
      to: '2026-12-19',
      items: [
        { menuItemId: String(KHICHURI), name: 'খিচুড়ি স্পেশাল', qty: 3, revenue: 45000 }, // tie on 3 units: higher revenue first
        { menuItemId: String(BORHANI), name: 'বোরহানি', qty: 3, revenue: 9000 },
      ],
    });
  });

  test('limit caps the list; a different range changes the ranking; empty range is an empty list', async () => {
    const { tok } = await fixture();
    expect((await api(tok.owner, '/reports/top-items?from=2026-12-18&to=2026-12-19&limit=1')).body.items).toHaveLength(1);
    const day17 = (await api(tok.owner, '/reports/top-items?from=2026-12-17&to=2026-12-17')).body.items;
    expect(day17).toEqual([{ menuItemId: String(KHICHURI), name: 'খিচুড়ি', qty: 9, revenue: 99999 }]);
    expect((await api(tok.owner, '/reports/top-items?from=2026-01-01&to=2026-01-02')).body.items).toEqual([]);
  });

  test('another restaurant\'s sales are not mixed in', async () => {
    const { tok, other } = await fixture();
    const mine = (await api(tok.owner, '/reports/top-items?from=2026-12-19&to=2026-12-19')).body.items;
    expect(mine.map((i) => i.qty)).toEqual([3, 2]); // borhani 3 (o4), khichuri 2 (o2): the foreign 8 borhani are absent
    const theirs = (await api(other.owner.token, '/reports/top-items?from=2026-12-19&to=2026-12-19')).body.items;
    expect(theirs).toEqual([{ menuItemId: String(BORHANI), name: 'বোরহানি', qty: 8, revenue: 88888 }]);
  });

  test('limit must be 1–50; the date rules are the same as for sales', async () => {
    const { tok } = await fixture();
    for (const q of ['limit=0', 'limit=51', 'limit=abc', 'from=2026-12-19&to=2026-12-18', 'from=2024-01-01&to=2026-12-31']) {
      expect([q, (await api(tok.owner, `/reports/top-items?${q}`)).status]).toEqual([q, 400]);
    }
    expect((await api(tok.owner, '/reports/top-items?limit=50')).status).toBe(200);
  });
});
