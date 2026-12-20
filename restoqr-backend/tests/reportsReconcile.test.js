import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { Order } from '../src/models/Order.js';
import { Payment } from '../src/models/Payment.js';
import { Refund } from '../src/models/Refund.js';
import { startDb, stopDb, clearDb } from './helpers.js';
import { createFlow } from './flowHelpers.js';

// P4-10: the report must equal the money that actually moved. Every number is recomputed here from the orders
// themselves (their own totals, read through the API) and a day function written independently of the server's.
// Boundaries are placed to the millisecond around Dhaka midnight (UTC+6, no daylight saving).
const app = createApp();
let f;
const PIN = '333333'; // a NEW approval PIN must be 6 digits (D32)
const HOUR = 3_600_000;

// Dhaka calendar day of an instant, written from scratch: shift by +6 h, read the UTC date.
const dhakaDay = (ms) => new Date(ms + 6 * HOUR).toISOString().slice(0, 10);
// The instant Dhaka's `day` starts, in UTC milliseconds.
const dayStart = (day) => Date.parse(`${day}T00:00:00.000Z`) - 6 * HOUR;

const D = ['2025-03-10', '2025-03-11', '2025-03-12', '2025-03-13']; // the days under test
const report = async (from, to) => f.ok(await f.call(f.tok.owner, 'get', `/reports/sales?from=${from}&to=${to}`));
const top = async (from, to, limit = 10) => f.ok(await f.call(f.tok.owner, 'get', `/reports/top-items?from=${from}&to=${to}&limit=${limit}`));

/** A paid order, then moved to the given instant (its order, and its payment, as if it had been paid then). */
async function paidAt(instantMs, lines) {
  const o = await f.orderIn('paid', { lines });
  const order = await f.getOrder(o.orderId);
  const when = new Date(instantMs);
  await Order.collection.updateOne({ _id: new mongoose.Types.ObjectId(o.orderId) }, { $set: { paidAt: when } });
  await Payment.collection.updateMany({ orderIds: new mongoose.Types.ObjectId(o.orderId) }, { $set: { paidAt: when } });
  return { ...o, order, day: dhakaDay(instantMs) };
}

/** Refund part of a paid order, approved, then moved to the given instant. */
async function refundAt(p, amount, instantMs) {
  const paymentId = (await f.getOrder(p.orderId)).paymentId;
  const made = f.ok(await f.call(f.tok.cashier, 'post', '/refunds', { paymentId, orderId: p.orderId, amount, reasonCode: 'quality_issue' }), 201).refund;
  f.ok(await f.call(f.tok.cashier, 'patch', `/refunds/${made.id}/approve`, { approverId: f.w.manager.id, pin: PIN }));
  await Refund.collection.updateOne({ _id: new mongoose.Types.ObjectId(made.id) }, { $set: { decidedAt: new Date(instantMs) } });
  return { amount, day: dhakaDay(instantMs) };
}

const sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
let paid = []; // every paid order with its day
let refunds = []; // every approved refund with its day

beforeAll(async () => {
  await startDb();
  await clearDb();
  f = await createFlow(app, 'rep');
  f.ok(await f.call(f.tok.owner, 'post', `/users/${f.w.manager.id}/reset-pin`, { pin: PIN }));
  const mid = (d, h, m = 0) => dayStart(d) + h * HOUR + m * 60_000;
  const L = (a, b, c) => [{ menuItemId: f.items.main.id, qty: a }, { menuItemId: f.items.side.id, qty: b }, { menuItemId: f.items.odd.id, qty: c }].filter((l) => l.qty > 0);
  // The boundaries: the last millisecond of D0, the first of D1, the last of D1, the first of D2; ordinary hours elsewhere.
  paid = [
    await paidAt(dayStart(D[1]) - 1, L(1, 0, 1)), // 23:59:59.999 on D0
    await paidAt(dayStart(D[1]), L(2, 1, 0)), // 00:00:00.000 on D1
    await paidAt(mid(D[1], 13, 30), L(0, 3, 1)),
    await paidAt(dayStart(D[2]) - 1, L(1, 1, 1)), // 23:59:59.999 on D1
    await paidAt(dayStart(D[2]), L(3, 0, 0)), // 00:00:00.000 on D2
    await paidAt(mid(D[2], 6, 0), L(1, 2, 3)),
    await paidAt(mid(D[2], 18, 45), L(2, 2, 2)),
  ];
  // Approved refunds, one right at a boundary: it counts on the day it was DECIDED, not the day the order was paid.
  refunds = [
    await refundAt(paid[1], 1000, dayStart(D[2]) - 1), // decided 23:59:59.999 on D1
    await refundAt(paid[4], 2500, dayStart(D[3])), // decided 00:00:00.000 on D3
    await refundAt(paid[2], 7, mid(D[2], 9)),
  ];
  // A refund that was requested but never approved, and one that was denied, must not appear in any figure.
  const pending = paid[5];
  const pid = (await f.getOrder(pending.orderId)).paymentId;
  f.ok(await f.call(f.tok.cashier, 'post', '/refunds', { paymentId: pid, orderId: pending.orderId, amount: 500, reasonCode: 'quality_issue' }), 201);
  const denied = f.ok(await f.call(f.tok.cashier, 'post', '/refunds', { paymentId: pid, orderId: pending.orderId, amount: 400, reasonCode: 'quality_issue' }), 201).refund;
  f.ok(await f.call(f.tok.cashier, 'patch', `/refunds/${denied.id}/deny`, { approverId: f.w.manager.id, pin: PIN }));
}, 300_000);
afterAll(stopDb);

const expectDay = (day) => {
  const o = paid.filter((p) => p.day === day).map((p) => p.order);
  const r = refunds.filter((x) => x.day === day);
  return {
    orders: o.length,
    subtotal: sum(o, 'subtotal'),
    vat: sum(o, 'vat'),
    serviceCharge: sum(o, 'serviceCharge'),
    gross: sum(o, 'total'),
    refunds: sum(r, 'amount'),
    refundCount: r.length,
    net: sum(o, 'total') - sum(r, 'amount'),
  };
};

describe('the day each sale and refund belongs to', () => {
  test('the fixture really sits on both sides of Dhaka midnight (the test checks itself)', () => {
    expect(paid.map((p) => p.day)).toEqual([D[0], D[1], D[1], D[1], D[2], D[2], D[2]]);
    expect(refunds.map((r) => r.day)).toEqual([D[1], D[3], D[2]]);
  });

  test.each(D)('%s: every figure equals what the orders and refunds add up to', async (day) => {
    const r = await report(day, day);
    expect(r.byDay).toHaveLength(1);
    expect(r.byDay[0]).toEqual({ date: day, ...expectDay(day) });
    expect(r).toMatchObject(expectDay(day));
  });

  test('a one-millisecond difference moves a sale to the neighbouring day', async () => {
    const d0 = await report(D[0], D[0]);
    const d1 = await report(D[1], D[1]);
    expect(d0.orders).toBe(1); // 23:59:59.999
    expect(d1.orders).toBe(3); // 00:00:00.000, 13:30 and 23:59:59.999
    expect(d0.gross).toBe(paid[0].order.total);
  });

  test('a refund counts on the day it was approved, not the day the order was paid', async () => {
    const d1 = await report(D[1], D[1]);
    expect(d1.refunds).toBe(1000); // paid[1] was paid on D1, refunded at 23:59:59.999 on D1
    const d3 = await report(D[3], D[3]);
    expect(d3.refunds).toBe(2500); // paid[4] was paid on D2, refunded on D3
    expect(d3.orders).toBe(0);
    expect(d3.net).toBe(-2500); // refunded money with no sales that day is a negative net, not hidden
  });

  test('a requested or denied refund is in no figure at all', async () => {
    const all = await report(D[0], D[3]);
    expect(all.refundCount).toBe(3);
    expect(all.refunds).toBe(1000 + 2500 + 7);
  });
});

describe('ranges add up', () => {
  test('the whole period equals the sum of its days, for every figure', async () => {
    const all = await report(D[0], D[3]);
    expect(all.byDay.map((d) => d.date)).toEqual(D); // zero-filled, in order, none missing
    for (const k of ['orders', 'subtotal', 'vat', 'serviceCharge', 'gross', 'refunds', 'refundCount', 'net']) {
      expect([k, all[k]]).toEqual([k, sum(all.byDay, k)]);
    }
    expect(all.gross).toBe(sum(paid.map((p) => p.order), 'total'));
    expect(all.net).toBe(all.gross - all.refunds);
  });

  test('gross is always subtotal + VAT + service charge, per day and in total', async () => {
    const all = await report(D[0], D[3]);
    for (const d of [all, ...all.byDay]) expect(d.gross).toBe(d.subtotal + d.vat + d.serviceCharge);
  });

  test('splitting a range in two and adding the halves gives the same answer', async () => {
    const [a, b, whole] = [await report(D[0], D[1]), await report(D[2], D[3]), await report(D[0], D[3])];
    for (const k of ['orders', 'gross', 'refunds', 'net', 'vat', 'serviceCharge']) expect([k, a[k] + b[k]]).toEqual([k, whole[k]]);
  });

  test('payments counts the payments taken in the range, once each', async () => {
    expect((await report(D[0], D[3])).payments).toBe(paid.length);
    expect((await report(D[1], D[1])).payments).toBe(3);
  });

  test('an empty day inside a range is a row of zeros, and a range outside all activity is all zeros', async () => {
    const quiet = await report('2025-01-01', '2025-01-03');
    expect(quiet.byDay).toHaveLength(3);
    for (const d of quiet.byDay) expect(d).toMatchObject({ orders: 0, gross: 0, refunds: 0, net: 0 });
    expect(quiet).toMatchObject({ orders: 0, payments: 0, gross: 0, net: 0 });
  });

  test('every figure is a whole number of paisa', async () => {
    const all = await report(D[0], D[3]);
    for (const d of [all, ...all.byDay]) for (const k of ['subtotal', 'vat', 'serviceCharge', 'gross', 'refunds', 'net']) expect(Number.isInteger(d[k])).toBe(true);
  });
});

describe('best sellers', () => {
  const sold = () => {
    const m = new Map();
    for (const p of paid) {
      for (const i of p.order.items) {
        const cur = m.get(i.menuItemId) ?? { qty: 0, revenue: 0 };
        m.set(i.menuItemId, { qty: cur.qty + i.qty, revenue: cur.revenue + i.lineTotal, name: i.name });
      }
    }
    return m;
  };

  test('units and revenue per dish equal the sum over the paid orders’ lines', async () => {
    const t = await top(D[0], D[3]);
    const expected = sold();
    expect(t.items).toHaveLength(expected.size);
    for (const row of t.items) expect([row.name, row.qty, row.revenue]).toEqual([expected.get(row.menuItemId).name, expected.get(row.menuItemId).qty, expected.get(row.menuItemId).revenue]);
  });

  test('ordered by units, then revenue, and `limit` cuts the list', async () => {
    const t = await top(D[0], D[3]);
    for (let i = 1; i < t.items.length; i++) {
      const [a, b] = [t.items[i - 1], t.items[i]];
      expect(a.qty > b.qty || (a.qty === b.qty && a.revenue >= b.revenue)).toBe(true);
    }
    expect((await top(D[0], D[3], 1)).items).toHaveLength(1);
  });

  test('the same boundaries apply: only orders paid inside the days are counted', async () => {
    const d0 = await top(D[0], D[0]);
    expect(sum(d0.items, 'qty')).toBe(sum(paid[0].order.items, 'qty'));
    expect(sum((await top(D[3], D[3])).items, 'qty')).toBe(0); // only a refund happened on D3
  });

  test('revenue before VAT and service charge: the revenues add up to the subtotals', async () => {
    const t = await top(D[0], D[3]);
    expect(sum(t.items, 'revenue')).toBe((await report(D[0], D[3])).subtotal);
  });
});

describe('asking for something unreasonable', () => {
  const bad = (qs) => f.call(f.tok.owner, 'get', `/reports/sales?${qs}`);
  test.each([
    ['to before from', 'from=2025-03-12&to=2025-03-10'],
    ['not a date', 'from=yesterday'],
    ['an impossible day', 'from=2025-02-30'],
    ['more than a year', 'from=2024-01-01&to=2025-03-10'],
  ])('%s is a 400 that says so', async (_n, qs) => {
    const res = await bad(qs);
    expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_ERROR']);
  });

  test('exactly 366 days is fine, with a row for each', async () => {
    const r = await report('2024-03-10', '2025-03-10');
    expect(r.byDay).toHaveLength(366);
  });
});
