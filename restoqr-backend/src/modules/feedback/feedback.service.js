import { Feedback } from '../../models/Feedback.js';
import { Order } from '../../models/Order.js';
import { Table } from '../../models/Table.js';
import { stateInvalid } from '../orders/orders.service.js';
import { notFound } from '../../utils/errors.js';

// Only a dish that reached the guest can be rated: served, or already paid (the guest often rates while paying).
const RATABLE = ['served', 'paid'];

/**
 * A guest rates one of their own table's orders. `visible` is the same window the guest's order view uses (the party's own
 * orders, nothing of the previous or next party), so a foreign order is a 404. Sending it twice is the same row: the
 * second call returns the first answer and changes nothing (a retried tap, or a guest who reopens the page).
 */
export async function giveFeedback({ orderId, tableId, placedAt, guestParty }, { rating, comment }) {
  const order = await Order.findOne({ _id: orderId, tableId, ...(placedAt && { placedAt }), ...(guestParty && { guestParty }) });
  if (!order) throw notFound();
  if (!RATABLE.includes(order.status)) throw stateInvalid();

  const existing = await Feedback.findOne({ orderId: order._id });
  if (existing) return { feedback: existing, replayed: true };

  const table = await Table.findOne({ _id: tableId }).select('label').lean();
  try {
    const feedback = await Feedback.create({
      orderId: order._id,
      tableId,
      orderNo: order.orderNo,
      tableLabel: table?.label,
      rating,
      ...(comment && { comment }),
    });
    return { feedback, replayed: false };
  } catch (err) {
    if (err?.code !== 11000) throw err;
    return { feedback: await Feedback.findOne({ orderId: order._id }), replayed: true }; // two taps in the same instant
  }
}

/** Newest first, `limit + 1` rows so the route can tell whether there is another page. */
export const listFeedback = ({ limit, cursor }) => Feedback.find(cursor ? { _id: { $lt: cursor } } : {}).sort({ _id: -1 }).limit(limit + 1).lean();

/** How many ratings, the average and how many of each star. Integers and one-decimal average, all from the stored rows. */
export async function summary() {
  const rows = await Feedback.aggregate([{ $group: { _id: '$rating', n: { $sum: 1 } } }]);
  const stars = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of rows) stars[r._id] = r.n;
  const count = Object.values(stars).reduce((a, b) => a + b, 0);
  const total = Object.entries(stars).reduce((sum, [star, n]) => sum + Number(star) * n, 0);
  return { count, average: count ? Math.round((total / count) * 10) / 10 : null, stars };
}
