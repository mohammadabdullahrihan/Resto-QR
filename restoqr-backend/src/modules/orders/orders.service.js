import { Order } from '../../models/Order.js';
import { Table } from '../../models/Table.js';
import { AuditLog } from '../../models/AuditLog.js';
import { buildLines, etaOf, totalsFor, toOrderItems } from './orderPricing.js';
import { emitOrderConfirmed, emitOrderRejected } from './orders.events.js';
import { getTenantId } from '../../utils/tenantContext.js';
import { AppError, badRequest, forbidden, notFound } from '../../utils/errors.js';
import { emitOrderStatus } from './orders.events.js';
import { consumeStock, restoreStock } from '../menu/stock.js';

export const stateInvalid = () => new AppError(409, 'ORDER_STATE_INVALID', 'The order status has changed');

/**
 * The customer withdraws an order, allowed only while it is still `placed` (nobody has accepted it
 * yet). A conditional update decides races: if a waiter confirms at the same moment, exactly one wins.
 * Repeating the cancel of an already-customer-cancelled order is harmless (200), so a lost response
 * can simply be retried.
 */
export async function cancelByCustomer(orderId, tableId, { guestParty } = {}) {
  const own = await Order.findOne({ _id: orderId, tableId, ...(guestParty && { guestParty }) });
  if (!own) throw notFound();
  if (own.status === 'cancelled' && !own.cancelledBy) return own;

  const cancelled = await Order.findOneAndUpdate(
    { _id: own._id, tableId, status: 'placed' },
    { $set: { status: 'cancelled', cancelledAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!cancelled) throw stateInvalid();

  emitOrderStatus(getTenantId(), cancelled, { rooms: ['waiters'] });
  return cancelled;
}

// ---- staff operations -----------------------------------------------------------------------

const KITCHEN_VISIBLE = ['confirmed', 'preparing', 'ready'];

export async function getOrder(id) {
  const order = await Order.findById(id);
  if (!order) throw notFound();
  return order;
}

/** Orders for the staff apps. Kitchen only ever sees what has been confirmed for cooking. */
export function listOrders({ role }, { status, tableId, since, cursor, limit }) {
  let statuses = status;
  if (role === 'kitchen') {
    if (statuses && statuses.some((s) => !KITCHEN_VISIBLE.includes(s))) throw forbidden('Insufficient role', 'ROLE_FORBIDDEN');
    statuses = statuses ?? KITCHEN_VISIBLE;
  }
  // Work queues (status filter / since) read oldest-first; plain history reads newest-first.
  const ascending = !!(statuses || since);
  const filter = {
    ...(statuses && { status: { $in: statuses } }),
    ...(tableId && { tableId }),
    ...(since && { placedAt: { $gte: new Date(since) } }),
    ...(cursor && { _id: ascending ? { $gt: cursor } : { $lt: cursor } }),
  };
  return Order.find(filter).sort({ _id: ascending ? 1 : -1 }).limit(limit + 1);
}

const audit = (req, action, order, before, after) =>
  AuditLog.create({ restaurantId: req.user.restaurantId, actorId: req.user.id, action, entity: 'order', entityId: order._id, before, after, ip: req.ip });

const linesView = (o) => ({
  items: o.items.map((i) => ({ name: i.nameSnapshot, variant: i.variantSnapshot?.name ?? null, unitPrice: i.unitPrice, qty: i.qty, note: i.note ?? null })),
  subtotal: o.subtotal,
  vat: o.vat,
  serviceCharge: o.serviceCharge,
  total: o.total,
});

const tableOf = (order) => Table.findById(order.tableId);

/**
 * placed → confirmed. The waiter may first replace the lines (audited before/after); unchanged lines
 * keep the price the customer saw. One conditional update decides races with reject/cancel.
 */
export async function confirmOrder(req, id, { items } = {}) {
  const order = await getOrder(id);
  if (order.status !== 'placed') throw stateInvalid();

  const now = new Date();
  const set = { status: 'confirmed', confirmedAt: now, confirmedBy: req.user.id };
  if (items) {
    const lines = await buildLines(items, { reuse: order.items });
    const totals = totalsFor(lines, { vatPercent: order.vatPercentSnapshot, serviceChargePercent: order.serviceChargePercentSnapshot });
    Object.assign(set, { items: toOrderItems(lines, totals), etaMin: etaOf(lines), subtotal: totals.subtotal, vat: totals.vat, serviceCharge: totals.serviceCharge, total: totals.total });
  }
  const before = linesView(order);
  const confirmed = await Order.findOneAndUpdate({ _id: order._id, status: 'placed' }, { $set: set }, { returnDocument: 'after' });
  if (!confirmed) throw stateInvalid();

  if (items) await audit(req, 'order.edit', confirmed, before, linesView(confirmed));
  await consumeStock(req.user.restaurantId, confirmed.items); // counted dishes go down now that the order is real (D95)
  const table = await tableOf(confirmed);
  emitOrderConfirmed(req.user.restaurantId, confirmed, table);
  emitOrderStatus(req.user.restaurantId, confirmed, { rooms: ['waiters'] });
  return confirmed;
}

/** placed → rejected, with a reason code the customer is shown. */
export async function rejectOrder(req, id, { reasonCode, note }) {
  const order = await getOrder(id);
  const rejected = await Order.findOneAndUpdate(
    { _id: order._id, status: 'placed' },
    { $set: { status: 'rejected', rejectedAt: new Date(), rejectedBy: req.user.id, rejectionReasonCode: reasonCode, ...(note && { rejectionNote: note }) } },
    { returnDocument: 'after' },
  );
  if (!rejected) throw stateInvalid();
  await audit(req, 'order.reject', rejected, { status: 'placed' }, { status: 'rejected', reasonCode, ...(note && { note }) });
  emitOrderRejected(req.user.restaurantId, rejected);
  emitOrderStatus(req.user.restaurantId, rejected, { rooms: ['waiters'] });
  return rejected;
}

// Who may request each progress step, and the only status it may start from.
const STEPS = {
  preparing: { from: 'confirmed', roles: ['kitchen', 'manager', 'owner'], set: () => ({ preparingAt: new Date(), 'items.$[].status': 'preparing' }) },
  ready: { from: 'preparing', roles: ['kitchen', 'manager', 'owner'], set: () => ({ readyAt: new Date(), 'items.$[].status': 'ready' }) },
  served: { from: 'ready', roles: ['waiter', 'manager', 'owner'], set: () => ({ servedAt: new Date() }) },
};

export async function advanceStatus(req, id, to) {
  const step = STEPS[to];
  if (!step.roles.includes(req.user.role)) throw forbidden('Insufficient role', 'ROLE_FORBIDDEN');
  const updated = await Order.findOneAndUpdate({ _id: id, status: step.from }, { $set: { status: to, ...step.set() } }, { returnDocument: 'after' });
  if (!updated) {
    if (await Order.exists({ _id: id })) throw stateInvalid();
    throw notFound();
  }
  emitOrderStatus(req.user.restaurantId, updated);
  return updated;
}

/**
 * Staff cancel. A merely `placed` order may be cancelled by any waiter+ (reason optional). Once it
 * has been confirmed (confirmed / preparing) only a manager or owner may cancel it, and a reason is
 * mandatory and audited. `ready`, `served`, `paid`, `rejected`, `cancelled` cannot be cancelled.
 */
export async function cancelOrder(req, id, { reasonCode, note }) {
  const order = await getOrder(id);
  if (order.status === 'confirmed' || order.status === 'preparing') {
    if (!['manager', 'owner'].includes(req.user.role)) throw forbidden('Insufficient role', 'ROLE_FORBIDDEN');
    if (!reasonCode) throw badRequest('Validation failed', 'VALIDATION_ERROR', [{ path: 'reasonCode', message: 'required to cancel a confirmed order' }]);
  } else if (order.status !== 'placed') {
    throw stateInvalid();
  }

  const from = order.status;
  const cancelled = await Order.findOneAndUpdate(
    { _id: order._id, status: from },
    { $set: { status: 'cancelled', cancelledAt: new Date(), cancelledBy: req.user.id, ...(reasonCode && { cancelReasonCode: reasonCode }) } },
    { returnDocument: 'after' },
  );
  if (!cancelled) throw stateInvalid();
  if (from !== 'placed') await restoreStock(cancelled.items); // it had been counted at confirmation (D95)
  await audit(req, 'order.cancel', cancelled, { status: from }, { status: 'cancelled', ...(reasonCode && { reasonCode }), ...(note && { note }) });
  emitOrderStatus(req.user.restaurantId, cancelled, { rooms: from === 'placed' ? ['waiters'] : ['waiters', 'kitchen'] });
  return cancelled;
}
