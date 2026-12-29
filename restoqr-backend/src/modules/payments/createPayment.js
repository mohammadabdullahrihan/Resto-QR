import mongoose from '../../config/mongoose.js';
import { Payment } from '../../models/Payment.js';
import { Order } from '../../models/Order.js';
import { TableSession } from '../../models/TableSession.js';
import { Table } from '../../models/Table.js';
import { AuditLog } from '../../models/AuditLog.js';
import { getTenantId } from '../../utils/tenantContext.js';
import { AppError, badRequest, conflict, notFound } from '../../utils/errors.js';
import { emitOrderStatus } from '../orders/orders.events.js';
import { ROOMS } from '../../sockets/events.js';
import { dropTableLater } from '../../sockets/emit.js';
import { stateInvalid } from '../orders/orders.service.js';

const isDuplicateKey = (e) => e?.code === 11000;
// An order in any of these still has work or money outstanding, so the table is not finished.
const OPEN_ORDER_STATUSES = ['placed', 'confirmed', 'preparing', 'ready', 'served'];

const sameRequest = (payment, { sessionId, orderIds, method, tip = 0 }) =>
  String(payment.sessionId) === String(sessionId) &&
  payment.method === method &&
  (payment.tip ?? 0) === tip &&
  [...payment.orderIds].map(String).sort().join() === [...orderIds].map(String).sort().join();

/**
 * Take a payment for served orders of one table session. The single place money is recorded.
 * Must run inside the tenant context.
 *
 * Never trusted from the caller: the amount (added up from the orders' own totals), `receivedBy`,
 * the order statuses. Idempotent on `idempotencyKey`: a retry returns the original payment and
 * records nothing. Everything that changes (payment, orders -> `paid`, session closing, audit row)
 * commits together or not at all.
 *
 * @returns {Promise<{payment: import('mongoose').Document, orders: object[], session: object, replayed: boolean}>}
 */
export async function createPayment(input, actor) {
  const { sessionId, orderIds, method, tendered, trxId, idempotencyKey, tip = 0 } = input;
  const restaurantId = getTenantId();

  // 1. Idempotency first, so a retry always gets its original answer, even after the session closed.
  const earlier = await Payment.findOne({ idempotencyKey });
  if (earlier) return replay(earlier, input);

  // 2. Preconditions: the session, and that every order is in it, served and unpaid.
  const session = await TableSession.findById(sessionId);
  if (!session) throw notFound();
  if (!session.isOpen) throw new AppError(409, 'SESSION_CLOSED', 'This table session is already closed');

  const orders = await Order.find({ _id: { $in: orderIds }, sessionId: session._id });
  if (orders.length !== orderIds.length) throw notFound(); // unknown, or from another session
  const notReady = orders.filter((o) => o.status !== 'served');
  if (notReady.length) {
    throw new AppError(409, 'ORDER_STATE_INVALID', 'Only served, unpaid orders can be paid', { orderIds: notReady.map((o) => String(o._id)) });
  }

  // 3. The amount is the sum of what the orders say they cost.
  const amount = orders.reduce((n, o) => n + o.total, 0);
  if (tip > amount) throw badRequest('The tip cannot be more than the bill', 'VALIDATION_ERROR', [{ path: 'tip', message: `must be at most ${amount}` }]);
  // What the guest hands over covers the bill and the tip; the tip is no part of the sale (no VAT, not in the reports' gross).
  const cash = method === 'cash' ? { tendered, change: tendered - amount - tip } : {};
  if (method === 'cash' && tendered < amount + tip) {
    throw badRequest('The cash handed over does not cover the bill', 'VALIDATION_ERROR', [{ path: 'tendered', message: `must be at least ${amount + tip}` }]);
  }

  // 4. One transaction.
  const paidAt = new Date();
  let payment;
  let closed = false;
  try {
    await mongoose.connection.transaction(async (txn) => {
      closed = false;
      [payment] = await Payment.create(
        [{ sessionId: session._id, orderIds: orders.map((o) => o._id), method, amount, ...(tip > 0 && { tip }), ...cash, trxId, idempotencyKey, receivedBy: actor.id, paidAt }],
        { session: txn },
      );

      // Conditional on `served`: if another cashier paid or cancelled one of them in the meantime,
      // fewer orders match and the whole payment rolls back.
      const marked = await Order.updateMany(
        { _id: { $in: orders.map((o) => o._id) }, sessionId: session._id, status: 'served' },
        { $set: { status: 'paid', paidAt, paymentId: payment._id } },
        { session: txn },
      );
      if (marked.modifiedCount !== orders.length) throw stateInvalid();

      // The table is finished when nothing is left to cook, serve or pay.
      const outstanding = await Order.countDocuments({ sessionId: session._id, status: { $in: OPEN_ORDER_STATUSES } }).session(txn);
      if (outstanding === 0) {
        await TableSession.updateOne({ _id: session._id, isOpen: true }, { $set: { status: 'closed', isOpen: false, closedAt: paidAt } }, { session: txn });
        // The party is done: bump the table's guestEpoch so their QR token can no longer order (middleware/tableAuth.js).
        // Same transaction as the close, so one cannot happen without the other.
        await Table.updateOne({ _id: session.tableId, kind: { $ne: 'takeaway' } }, { $set: { guestEpoch: paidAt.getTime() } }, { session: txn }); // a takeaway link has no party to retire (D98)
        closed = true;
      }

      await AuditLog.create(
        [{ restaurantId, actorId: actor.id, ip: actor.ip, action: 'payment.create', entity: 'payment', entityId: payment._id, after: { sessionId: String(session._id), orderIds: orders.map((o) => String(o._id)), method, amount, ...(tip > 0 && { tip }), trxId } }],
        { session: txn },
      );
    });
  } catch (e) {
    if (isDuplicateKey(e)) return recoverFromDuplicate(e, input);
    throw e;
  }

  // 5. After the commit: tell the floor. (Failures here never fail the request.)
  const paid = await Order.find({ _id: { $in: orders.map((o) => o._id) } });
  for (const o of paid) emitOrderStatus(restaurantId, o, { rooms: [ROOMS.WAITERS] });
  // The party is gone: after a short grace, end the sockets still on their table's room so they cannot receive the next
  // party's live events (a reconnect with the old token is refused, see sockets/index.js).
  if (closed) dropTableLater(restaurantId, session.tableId);
  return { payment, orders: paid, session: { id: String(session._id), status: closed ? 'closed' : session.status }, replayed: false };
}

/** A unique index fired: either the same key raced (return the winner) or the TrxID was already used. */
async function recoverFromDuplicate(e, input) {
  if (e.keyPattern?.idempotencyKey !== undefined) {
    const winner = await Payment.findOne({ idempotencyKey: input.idempotencyKey });
    if (winner) return replay(winner, input);
  }
  if (e.keyPattern?.trxId !== undefined) {
    throw new AppError(409, 'DUPLICATE', 'This TrxID has already been used', { field: 'trxId' });
  }
  throw e;
}

/** The same key may only repeat the same request; a different one under that key is a client bug. */
async function replay(payment, input) {
  if (!sameRequest(payment, input)) throw conflict('This idempotency key was already used for a different payment', 'DUPLICATE');
  const [orders, session] = await Promise.all([Order.find({ _id: { $in: payment.orderIds } }), TableSession.findById(payment.sessionId)]);
  return { payment, orders, session: { id: String(payment.sessionId), status: session?.status ?? 'closed' }, replayed: true };
}
