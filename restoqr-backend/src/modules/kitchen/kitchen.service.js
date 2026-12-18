import { Order } from '../../models/Order.js';
import { Table } from '../../models/Table.js';
import { stateInvalid } from '../orders/orders.service.js';
import { emitOrderStatus } from '../orders/orders.events.js';
import { notFound } from '../../utils/errors.js';

const COOKING = ['confirmed', 'preparing', 'ready'];

/** The kitchen queue: confirmed orders only, oldest first, each with its table label. */
export async function listKitchenOrders({ status, limit, cursor }) {
  const rows = await Order.find({ status: { $in: status ?? COOKING }, ...(cursor && { _id: { $gt: cursor } }) })
    .sort({ _id: 1 })
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const tables = await Table.find({ _id: { $in: [...new Set(page.map((o) => String(o.tableId)))] } }).select('label');
  const labels = new Map(tables.map((t) => [String(t._id), t.label]));
  return { items: page, labels, nextCursor: rows.length > limit ? String(page[page.length - 1]._id) : null };
}

// Per-item progress is forward-only: pending → preparing → ready (pending may jump straight to ready).
const ALLOWED_FROM = { preparing: ['pending'], ready: ['pending', 'preparing'] };

/**
 * Move one line of an order forward on the kitchen display. The order follows its lines:
 * the first line that starts moves a `confirmed` order to `preparing`, and when every line is
 * `ready` the order becomes `ready`. Each step is a conditional update, so two cooks tapping at the
 * same moment can never double-apply or skip a state, and repeating a tap is harmless.
 */
export async function setItemStatus(req, orderId, itemId, to) {
  const restaurantId = req.user.restaurantId;
  const order = await Order.findById(orderId);
  const line = order?.items.id(itemId);
  if (!order || !line) throw notFound();
  if (!['confirmed', 'preparing'].includes(order.status)) throw stateInvalid();
  if (line.status === to) return order; // already there: a retried tap

  const moved = await Order.findOneAndUpdate(
    { _id: order._id, status: { $in: ['confirmed', 'preparing'] }, items: { $elemMatch: { _id: line._id, status: { $in: ALLOWED_FROM[to] } } } },
    { $set: { 'items.$[line].status': to } },
    { arrayFilters: [{ 'line._id': line._id }], returnDocument: 'after' },
  );
  if (!moved) throw stateInvalid();

  let current = moved;
  if (current.status === 'confirmed') {
    const started = await Order.findOneAndUpdate({ _id: order._id, status: 'confirmed' }, { $set: { status: 'preparing', preparingAt: new Date() } }, { returnDocument: 'after' });
    if (started) {
      current = started;
      emitOrderStatus(restaurantId, current);
    }
  }
  if (current.items.every((i) => i.status === 'ready')) {
    const done = await Order.findOneAndUpdate({ _id: order._id, status: { $in: ['confirmed', 'preparing'] } }, { $set: { status: 'ready', readyAt: new Date() } }, { returnDocument: 'after' });
    if (done) {
      current = done;
      emitOrderStatus(restaurantId, current);
    }
  }
  return (await Order.findById(order._id)) ?? current;
}
