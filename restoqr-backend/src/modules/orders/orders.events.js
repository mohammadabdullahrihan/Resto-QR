import { emitSafe } from '../../sockets/emit.js';
import { EVENTS, ROOMS } from '../../sockets/events.js';

// Emitted AFTER the database commit, with minimal DTOs (04 §6): never a full document, never money
// for the kitchen. A failed emit never fails the request (emitSafe).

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
  emitSafe(restaurantId, ROOMS.table(order.tableId), EVENTS.ORDER_CONFIRMED, payload);
}

export function emitOrderStatus(restaurantId, order, { rooms = [ROOMS.WAITERS, ROOMS.KITCHEN] } = {}) {
  const payload = { id: String(order._id), status: order.status, at: new Date() };
  for (const room of rooms) emitSafe(restaurantId, room, EVENTS.ORDER_STATUS, payload);
  emitSafe(restaurantId, ROOMS.table(order.tableId), EVENTS.ORDER_STATUS, payload);
}

export function emitOrderRejected(restaurantId, order) {
  emitSafe(restaurantId, ROOMS.table(order.tableId), EVENTS.ORDER_REJECTED, {
    id: String(order._id),
    reasonCode: order.rejectionReasonCode,
    ...(order.rejectionNote && { note: order.rejectionNote }),
  });
}
