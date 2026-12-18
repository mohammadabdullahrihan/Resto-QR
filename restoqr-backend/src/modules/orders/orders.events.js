import { emitToRoom } from '../../sockets/index.js';
import { logger } from '../../utils/logger.js';

// Emitted AFTER the database commit. A failed emit must never fail the HTTP request: sockets are a
// hint and clients backfill over REST (04 §6).
const safe = (fn) => {
  try {
    fn();
  } catch (err) {
    logger.warn({ err: err.message }, 'socket emit failed');
  }
};

const tableRoom = (tableId) => `table:${tableId}`;

export function emitOrderNew(restaurantId, order, table) {
  safe(() =>
    emitToRoom(restaurantId, 'waiters', 'order:new', {
      id: String(order._id),
      orderNo: order.orderNo,
      tableId: String(order.tableId),
      tableLabel: table.label,
      itemCount: order.items.reduce((n, i) => n + i.qty, 0),
      total: order.total,
      placedAt: order.placedAt,
    }),
  );
}

export function emitOrderConfirmed(restaurantId, order, table) {
  const payload = {
    id: String(order._id),
    orderNo: order.orderNo,
    tableLabel: table.label,
    items: order.items.map((i) => ({ id: String(i._id), name: i.nameSnapshot, variant: i.variantSnapshot?.name ?? null, qty: i.qty, note: i.note ?? null })),
    confirmedAt: order.confirmedAt,
  };
  safe(() => {
    emitToRoom(restaurantId, 'kitchen', 'order:confirmed', payload);
    emitToRoom(restaurantId, tableRoom(order.tableId), 'order:confirmed', payload);
  });
}

export function emitOrderStatus(restaurantId, order, { rooms = ['waiters', 'kitchen'] } = {}) {
  const payload = { id: String(order._id), status: order.status, at: new Date() };
  safe(() => {
    for (const room of rooms) emitToRoom(restaurantId, room, 'order:status', payload);
    emitToRoom(restaurantId, tableRoom(order.tableId), 'order:status', payload);
  });
}

export function emitOrderRejected(restaurantId, order) {
  safe(() =>
    emitToRoom(restaurantId, tableRoom(order.tableId), 'order:rejected', {
      id: String(order._id),
      reasonCode: order.rejectionReasonCode,
      ...(order.rejectionNote && { note: order.rejectionNote }),
    }),
  );
}
