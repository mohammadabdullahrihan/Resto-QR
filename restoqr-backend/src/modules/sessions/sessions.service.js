import { TableSession } from '../../models/TableSession.js';
import { Table } from '../../models/Table.js';
import { Order } from '../../models/Order.js';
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
    Table.find({ _id: { $in: sessions.map((s) => s.tableId) } }).select('label'),
    Order.aggregate([
      { $match: { sessionId: { $in: ids }, status: { $in: COUNTED_STATUSES } } },
      { $group: { _id: '$sessionId', orderCount: { $sum: 1 }, runningTotal: { $sum: { $cond: [{ $in: ['$status', DUE_STATUSES] }, '$total', 0] } } } },
    ]),
  ]);
  const labels = new Map(tables.map((t) => [String(t._id), t.label]));
  const totals = new Map(sums.map((s) => [String(s._id), s]));
  return sessions.map((session) => ({
    session,
    tableLabel: labels.get(String(session.tableId)) ?? null,
    orderCount: totals.get(String(session._id))?.orderCount ?? 0,
    runningTotal: totals.get(String(session._id))?.runningTotal ?? 0,
  }));
}

export async function getSession(id) {
  const session = await loadSession(id);
  const [table, orders] = await Promise.all([Table.findById(session.tableId).select('label'), ordersOf(session)]);
  return { session, tableLabel: table?.label ?? null, bill: computeBill(orders) };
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

  const table = await Table.findById(session.tableId).select('label');
  return { session, tableLabel: table?.label ?? null, bill };
}
