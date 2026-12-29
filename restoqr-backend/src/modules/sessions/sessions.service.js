import { TableSession } from '../../models/TableSession.js';
import { Table } from '../../models/Table.js';
import { Order } from '../../models/Order.js';
import { AuditLog } from '../../models/AuditLog.js';
import mongoose from '../../config/mongoose.js';
import { getTenantId } from '../../utils/tenantContext.js';
import { dropTableLater } from '../../sockets/emit.js';
import { emitOrderStatus } from '../orders/orders.events.js';
import { stateInvalid } from '../orders/orders.service.js';
import { AppError, notFound } from '../../utils/errors.js';

// What the customer owes: accepted orders, until they are paid. `placed` orders are not accepted yet
// (a waiter has not confirmed them); cancelled/rejected ones never count; `paid` ones are settled.
export const DUE_STATUSES = Object.freeze(['confirmed', 'preparing', 'ready', 'served']);
const COUNTED_STATUSES = [...DUE_STATUSES, 'paid'];

const sessionClosed = () => new AppError(409, 'SESSION_CLOSED', 'This table session is already closed');
const nothingToBill = () => new AppError(409, 'NOTHING_TO_BILL', 'There is no accepted order to bill');

/**
 * The bill of a session, computed from its orders every time (never stored), so it can never go
 * stale: money is the sum of the orders' own server-computed totals.
 */
export function computeBill(orders) {
  const due = { subtotal: 0, vat: 0, serviceCharge: 0, discount: 0, total: 0 };
  let paid = 0;
  let unserved = 0;
  const lines = orders.map((order) => {
    const billable = DUE_STATUSES.includes(order.status);
    if (billable) {
      for (const k of Object.keys(due)) due[k] += order[k];
      if (order.status !== 'served') unserved += 1;
    } else if (order.status === 'paid') {
      paid += order.total;
    }
    return { order, billable };
  });
  return { lines, due, paid, unservedCount: unserved };
}

async function loadSession(id) {
  const session = await TableSession.findById(id);
  if (!session) throw notFound();
  return session;
}

async function ordersOf(session) {
  return Order.find({ sessionId: session._id }).sort({ orderNo: 1, _id: 1 });
}

/** Open and billing sessions for the cashier's "open tables" screen, oldest first. */
export async function listSessions({ status, limit }) {
  const sessions = await TableSession.find({ isOpen: true, ...(status && { status }) }).sort({ openedAt: 1 }).limit(limit);
  const ids = sessions.map((s) => s._id);
  const [tables, sums] = await Promise.all([
    Table.find({ _id: { $in: sessions.map((s) => s.tableId) } }).select('label kind'),
    Order.aggregate([
      { $match: { sessionId: { $in: ids }, status: { $in: COUNTED_STATUSES } } },
      { $group: { _id: '$sessionId', orderNo: { $min: '$orderNo' }, orderCount: { $sum: 1 }, runningTotal: { $sum: { $cond: [{ $in: ['$status', DUE_STATUSES] }, '$total', 0] } } } },
    ]),
  ]);
  const labels = new Map(tables.map((t) => [String(t._id), t.label]));
  const kinds = new Map(tables.map((t) => [String(t._id), t.kind ?? 'dine']));
  const totals = new Map(sums.map((s) => [String(s._id), s]));
  return sessions.map((session) => ({
    session,
    tableLabel: labels.get(String(session.tableId)) ?? null,
    tableKind: kinds.get(String(session.tableId)) ?? 'dine',
    // a takeaway session holds one order, and its number is how the guest and the counter find each other
    ...(kinds.get(String(session.tableId)) === 'takeaway' && { orderNo: totals.get(String(session._id))?.orderNo }),
    orderCount: totals.get(String(session._id))?.orderCount ?? 0,
    runningTotal: totals.get(String(session._id))?.runningTotal ?? 0,
  }));
}

export async function getSession(id) {
  const session = await loadSession(id);
  const [table, orders] = await Promise.all([Table.findById(session.tableId).select('label kind'), ordersOf(session)]);
  return { session, tableLabel: table?.label ?? null, tableKind: table?.kind ?? 'dine', bill: computeBill(orders) };
}

/**
 * The cashier opens the bill: the session moves to `billing` and the totals are recomputed from
 * the orders as they are right now. Repeating it just recomputes. A new order placed meanwhile
 * returns the session to `open` (createOrder), so the next call picks that order up.
 */
export async function startBill(id) {
  const current = await loadSession(id);
  if (!current.isOpen) throw sessionClosed();

  const orders = await ordersOf(current);
  const bill = computeBill(orders);
  if (bill.due.total === 0) throw nothingToBill();

  // Conditional: a payment may close the session between the read above and this write.
  const session = await TableSession.findOneAndUpdate({ _id: current._id, isOpen: true }, { $set: { status: 'billing' } }, { returnDocument: 'after' });
  if (!session) throw sessionClosed();

  const table = await Table.findById(session.tableId).select('label kind');
  return { session, tableLabel: table?.label ?? null, tableKind: table?.kind ?? 'dine', bill };
}

/**
 * "Close the table without payment" (a party walked out): owner or manager only, because it writes money off.
 * Every `served` order of the session becomes `cancelled` (reason `other`, so it never counts as a sale), any `placed`
 * one that nobody accepted is cancelled too, the session closes and the table's guestEpoch moves on, so the next party
 * starts a clean bill and the old QR token can no longer order. All in one transaction; the amount written off is in
 * the audit row. Refused while an order is still being cooked (`confirmed`, `preparing`, `ready`): finish or cancel it first.
 */
export async function closeWithoutPayment(req, id, { note } = {}) {
  const restaurantId = getTenantId();
  const current = await loadSession(id);
  if (!current.isOpen) throw sessionClosed();

  const now = new Date();
  let cancelledIds = [];
  let writtenOff = 0;
  await mongoose.connection.transaction(async (txn) => {
    const session = await TableSession.findOne({ _id: current._id, isOpen: true }).session(txn);
    if (!session) throw sessionClosed();
    const orders = await Order.find({ sessionId: session._id }).session(txn);
    if (orders.some((o) => ['confirmed', 'preparing', 'ready'].includes(o.status))) throw stateInvalid();

    const toCancel = orders.filter((o) => o.status === 'placed' || o.status === 'served');
    cancelledIds = toCancel.map((o) => o._id);
    writtenOff = toCancel.filter((o) => o.status === 'served').reduce((sum, o) => sum + o.total, 0);
    if (toCancel.length) {
      const res = await Order.updateMany(
        { _id: { $in: cancelledIds }, sessionId: session._id, status: { $in: ['placed', 'served'] } },
        { $set: { status: 'cancelled', cancelledAt: now, cancelledBy: req.user.id, cancelReasonCode: 'other' } },
        { session: txn },
      );
      if (res.modifiedCount !== toCancel.length) throw stateInvalid();
    }
    await TableSession.updateOne({ _id: session._id, isOpen: true }, { $set: { status: 'closed', isOpen: false, closedAt: now } }, { session: txn });
    await Table.updateOne({ _id: session.tableId, kind: { $ne: 'takeaway' } }, { $set: { guestEpoch: now.getTime() } }, { session: txn }); // a takeaway link has no party to retire (D98)
    await AuditLog.create(
      [
        {
          restaurantId,
          actorId: req.user.id,
          ip: req.ip,
          action: 'session.close_unpaid',
          entity: 'session',
          entityId: session._id,
          after: { tableId: String(session.tableId), orderIds: cancelledIds.map(String), writtenOff, ...(note && { note }) },
        },
      ],
      { session: txn },
    );
  });

  const cancelled = await Order.find({ _id: { $in: cancelledIds } });
  for (const o of cancelled) emitOrderStatus(restaurantId, o, { rooms: ['waiters'] });
  dropTableLater(restaurantId, current.tableId);
  return { sessionId: String(current._id), status: 'closed', cancelledCount: cancelled.length, writtenOff };
}
