import { Order } from '../../models/Order.js';
import { getTenantId } from '../../utils/tenantContext.js';
import { AppError, notFound } from '../../utils/errors.js';
import { emitOrderStatus } from './orders.events.js';

export const stateInvalid = () => new AppError(409, 'ORDER_STATE_INVALID', 'The order status has changed');

/**
 * The customer withdraws an order, allowed only while it is still `placed` (nobody has accepted it
 * yet). A conditional update decides races: if a waiter confirms at the same moment, exactly one wins.
 * Repeating the cancel of an already-customer-cancelled order is harmless (200), so a lost response
 * can simply be retried.
 */
export async function cancelByCustomer(orderId, tableId) {
  const own = await Order.findOne({ _id: orderId, tableId });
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
