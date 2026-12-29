import { emitSafe } from '../../sockets/emit.js';
import { EVENTS, ROOMS } from '../../sockets/events.js';
import { notifyStaff } from '../push/push.service.js';

// Emitted AFTER the database commit, with minimal DTOs (04 §6): never a full document, never money
// for the kitchen. A failed emit never fails the request (emitSafe).

// A takeaway order is its guest's alone: nothing goes to the shared takeaway room (the guest's page polls instead), and the staff text says
// "takeaway" rather than "table" (D98).
const where = (table) => (table.kind === 'takeaway' ? 'টেকঅ্যাওয়ে' : `টেবিল ${table.label}`);

export function emitOrderNew(restaurantId, order, table) {
  emitSafe(restaurantId, ROOMS.WAITERS, EVENTS.ORDER_NEW, {
    id: String(order._id),
    orderNo: order.orderNo,
    tableId: String(order.tableId),
    tableLabel: table.label,
    itemCount: order.items.reduce((n, i) => n + i.qty, 0),
    total: order.total,
    placedAt: order.placedAt,
  });
  // The same news as a phone alert (D96): short, no money, no guest text.
  const count = order.items.reduce((n, i) => n + i.qty, 0);
  notifyStaff(restaurantId, ['waiter', 'manager', 'owner'], { title: 'নতুন অর্ডার', body: `${where(table)} · ${count}টি আইটেম`, url: '/staff/waiter', tag: `order-${order._id}` });
}

export function emitOrderConfirmed(restaurantId, order, table) {
  const payload = {
    id: String(order._id),
    orderNo: order.orderNo,
    tableLabel: table.label,
    items: order.items.map((i) => ({ id: String(i._id), name: i.nameSnapshot, variant: i.variantSnapshot?.name ?? null, qty: i.qty, note: i.note ?? null })),
    confirmedAt: order.confirmedAt,
  };
  emitSafe(restaurantId, ROOMS.KITCHEN, EVENTS.ORDER_CONFIRMED, payload);
  if (!order.guestParty) emitSafe(restaurantId, ROOMS.table(order.tableId), EVENTS.ORDER_CONFIRMED, payload);
  notifyStaff(restaurantId, ['kitchen'], { title: 'রান্নাঘরে নতুন অর্ডার', body: `${where(table)} · অর্ডার #${order.orderNo}`, url: '/staff/kitchen', tag: `kitchen-${order._id}` });
}

export function emitOrderStatus(restaurantId, order, { rooms = [ROOMS.WAITERS, ROOMS.KITCHEN] } = {}) {
  const payload = { id: String(order._id), status: order.status, at: new Date() };
  for (const room of rooms) emitSafe(restaurantId, room, EVENTS.ORDER_STATUS, payload);
  if (!order.guestParty) emitSafe(restaurantId, ROOMS.table(order.tableId), EVENTS.ORDER_STATUS, payload);
}

export function emitOrderRejected(restaurantId, order) {
  if (order.guestParty) return;
  emitSafe(restaurantId, ROOMS.table(order.tableId), EVENTS.ORDER_REJECTED, {
    id: String(order._id),
    reasonCode: order.rejectionReasonCode,
    ...(order.rejectionNote && { note: order.rejectionNote }),
  });
}
