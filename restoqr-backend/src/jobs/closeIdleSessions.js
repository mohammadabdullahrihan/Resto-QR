import mongoose from '../config/mongoose.js';
import { TableSession } from '../models/TableSession.js';
import { Order } from '../models/Order.js';
import { Table } from '../models/Table.js';
import { runUnscoped } from '../utils/tenantContext.js';
import { dropTableLater } from '../sockets/emit.js';

export const IDLE_MS = 12 * 60 * 60 * 1000;
// Anything still to cook, serve or pay keeps a table open (same set createPayment uses).
const ACTIVE = ['placed', 'confirmed', 'preparing', 'ready', 'served'];

/**
 * Close table sessions that were opened more than 12 h ago and have nothing left to do: a party that
 * left without the bill being closed must not keep the table "occupied" for tomorrow's guests.
 * Runs across every restaurant. A session that gets a new order while we look is left alone: the
 * closing write only matches if the session's order list is exactly what we checked.
 */
export function closeIdleSessions({ now = new Date(), idleMs = IDLE_MS, batch = 200 } = {}) {
  return runUnscoped(async () => {
    const stale = await TableSession.find({ isOpen: true, openedAt: { $lt: new Date(now.getTime() - idleMs) } })
      .sort({ openedAt: 1 })
      .limit(batch)
      .select('orderIds tableId restaurantId');
    let closed = 0;
    for (const session of stale) {
      if (await Order.exists({ sessionId: session._id, status: { $in: ACTIVE } })) continue;
      // One transaction, like a paid close: the party that walked away must not leave a token that can still order for the
      // next one, and a crash between the two writes must not leave a closed session with a live token.
      const didClose = await mongoose.connection.transaction(async (txn) => {
        const res = await TableSession.updateOne({ _id: session._id, isOpen: true, orderIds: session.orderIds }, { $set: { status: 'closed', isOpen: false, closedAt: now } }, { session: txn });
        if (!res.modifiedCount) return false;
        await Table.updateOne({ _id: session.tableId, restaurantId: session.restaurantId, kind: { $ne: 'takeaway' } }, { $set: { guestEpoch: Date.now() } }, { session: txn }); // a takeaway link has no party to retire (D98)
        return true;
      });
      if (didClose) {
        closed += 1;
        dropTableLater(session.restaurantId, session.tableId);
      }
    }
    return { checked: stale.length, closed };
  });
}
