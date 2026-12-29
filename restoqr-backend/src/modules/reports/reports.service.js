import { Order } from '../../models/Order.js';
import { Payment } from '../../models/Payment.js';
import { Refund } from '../../models/Refund.js';
import { dhakaRangeBounds } from '../../utils/time.js';

// Dhaka has no daylight saving, so a fixed offset buckets days exactly like utils/time.js does.
const dayOf = (field) => ({ $dateToString: { format: '%Y-%m-%d', date: field, timezone: '+06:00' } });

/** Every Dhaka day from..to inclusive, as 'YYYY-MM-DD' (so a quiet day shows up as zeros). */
function eachDay(from, to) {
  const days = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) days.push(new Date(t).toISOString().slice(0, 10));
  return days;
}

/**
 * Sales for a range of Dhaka days. What counts:
 *  - sales: orders that ended up `paid`, on the day they were paid (`paidAt`);
 *  - refunds: refunds that were APPROVED, on the day they were approved (`decidedAt`) — money
 *    given back today is today's refund even if the sale was last week.
 * net = gross − refunds. All amounts are integer paisa and come from the stored order totals.
 * Every aggregate is tenant-scoped by the plugin.
 */
export async function salesReport({ from, to }) {
  const { start, end } = dhakaRangeBounds(from, to);
  const [orderRows, refundRows, payments, tipRows] = await Promise.all([
    Order.aggregate([
      { $match: { status: 'paid', paidAt: { $gte: start, $lt: end } } },
      { $group: { _id: dayOf('$paidAt'), orders: { $sum: 1 }, subtotal: { $sum: '$subtotal' }, vat: { $sum: '$vat' }, serviceCharge: { $sum: '$serviceCharge' }, gross: { $sum: '$total' } } },
    ]),
    Refund.aggregate([
      { $match: { status: 'approved', decidedAt: { $gte: start, $lt: end } } },
      { $group: { _id: dayOf('$decidedAt'), refunds: { $sum: '$amount' }, refundCount: { $sum: 1 } } },
    ]),
    Payment.countDocuments({ paidAt: { $gte: start, $lt: end } }),
    // Tips are money handed over with a payment, not sales (D97): summed apart, never inside gross or net.
    Payment.aggregate([{ $match: { paidAt: { $gte: start, $lt: end }, tip: { $gt: 0 } } }, { $group: { _id: null, tips: { $sum: '$tip' }, tipCount: { $sum: 1 } } }]),
  ]);

  const sold = new Map(orderRows.map((r) => [r._id, r]));
  const back = new Map(refundRows.map((r) => [r._id, r]));
  const byDay = eachDay(from, to).map((date) => {
    const o = sold.get(date);
    const r = back.get(date);
    const gross = o?.gross ?? 0;
    const refunds = r?.refunds ?? 0;
    return { date, orders: o?.orders ?? 0, subtotal: o?.subtotal ?? 0, vat: o?.vat ?? 0, serviceCharge: o?.serviceCharge ?? 0, gross, refunds, refundCount: r?.refundCount ?? 0, net: gross - refunds };
  });

  const sum = (k) => byDay.reduce((n, d) => n + d[k], 0);
  return {
    from,
    to,
    orders: sum('orders'),
    payments,
    subtotal: sum('subtotal'),
    vat: sum('vat'),
    serviceCharge: sum('serviceCharge'),
    gross: sum('gross'),
    refunds: sum('refunds'),
    refundCount: sum('refundCount'),
    net: sum('net'),
    tips: tipRows[0]?.tips ?? 0,
    tipCount: tipRows[0]?.tipCount ?? 0,
    byDay,
  };
}

/** Best sellers among the orders paid in the range: units sold, then revenue before VAT/service. */
export async function topItems({ from, to, limit }) {
  const { start, end } = dhakaRangeBounds(from, to);
  const rows = await Order.aggregate([
    { $match: { status: 'paid', paidAt: { $gte: start, $lt: end } } },
    { $sort: { paidAt: 1 } }, // so `$last` below is the name as of the most recent sale
    { $unwind: '$items' },
    { $group: { _id: '$items.menuItemId', name: { $last: '$items.nameSnapshot' }, qty: { $sum: '$items.qty' }, revenue: { $sum: '$items.lineTotal' } } },
    { $sort: { qty: -1, revenue: -1, _id: 1 } },
    { $limit: limit },
  ]);
  return { from, to, items: rows.map((r) => ({ menuItemId: String(r._id), name: r.name, qty: r.qty, revenue: r.revenue })) };
}
