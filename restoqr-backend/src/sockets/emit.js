import { emitToRoom, disconnectRoom, disconnectRestaurant, disconnectUser } from './index.js';
import { ROOMS } from './events.js';
import { logger } from '../utils/logger.js';

/**
 * Emit AFTER the database commit. Sockets are a hint (clients backfill over REST), so a failure here
 * must never fail the HTTP request that caused it.
 */
export function emitSafe(restaurantId, room, event, payload) {
  try {
    emitToRoom(restaurantId, room, event, payload);
  } catch (err) {
    logger.warn({ err: err.message, event }, 'socket emit failed');
  }
}

/** Drop every live socket of a restaurant, staff and customers (it was suspended). */
export const dropRestaurant = (restaurantId) => safely(() => disconnectRestaurant(restaurantId));
/** Drop the live sockets of one table's customers (QR rotated / table deactivated). */
export const dropTable = (restaurantId, tableId) => safely(() => disconnectRoom(restaurantId, ROOMS.table(tableId)));
/** `dropTable` after a short grace, so the last event of the closing party is delivered first. Never keeps the process alive. */
export function dropTableLater(restaurantId, tableId, ms = 3000) {
  setTimeout(() => dropTable(restaurantId, tableId), ms).unref?.();
}
/** Drop the live sockets of one staff member (deactivated / role or PIN changed). */
export const dropUser = (userId) => safely(() => disconnectUser(userId));

function safely(fn) {
  try {
    fn();
  } catch (err) {
    logger.warn({ err: err.message }, 'socket disconnect failed');
  }
}
