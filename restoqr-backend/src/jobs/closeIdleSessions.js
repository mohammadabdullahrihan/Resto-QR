import { TableSession } from '../models/TableSession.js';
import { Order } from '../models/Order.js';
import { Table } from '../models/Table.js';
import { runUnscoped } from '../utils/tenantContext.js';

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
      const res = await TableSession.updateOne({ _id: session._id, isOpen: true, orderIds: session.orderIds }, { $set: { status: 'closed', isOpen: false, closedAt: now } });
      if (res.modifiedCount) {
        // Same as a paid close: the party that walked away must not leave a token that can still order for the next one.
        await Table.updateOne({ _id: session.tableId, restaurantId: session.restaurantId }, { $set: { guestEpoch: Date.now() } });
        closed += 1;
      }
    }
    return { checked: stale.length, closed };
  });
}
