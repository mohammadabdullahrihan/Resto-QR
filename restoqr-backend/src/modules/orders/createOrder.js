import mongoose from '../../config/mongoose.js';
import { Order } from '../../models/Order.js';
import { Table } from '../../models/Table.js';
import { TableSession, openOrAttachSession, openTakeawaySession } from '../../models/TableSession.js';
import { nextOrderNo } from '../../models/Counter.js';
import { dhakaDate } from '../../utils/time.js';
import { getTenantId } from '../../utils/tenantContext.js';
import { runSerially } from '../../utils/keyedQueue.js';
import { FREE_PLAN_MONTHLY_ORDERS, monthStartOf } from '../../utils/planLimits.js';
import { AppError, conflict, forbidden, notFound } from '../../utils/errors.js';
import { buildLines, etaOf, totalsFor, loadRestaurant, toOrderItems } from './orderPricing.js';
import { emitOrderNew, emitOrderConfirmed } from './orders.events.js';

const isDuplicateKey = (e) => e?.code === 11000;
const MAX_SESSION_ATTEMPTS = 3;
class SessionClosedRace extends Error {}

/**
 * Create an order (customer QR or waiter) — the single place where an order's prices and totals are
 * born. Must run inside the tenant context.
 *
 * Never trusted from the caller: prices, names, totals, status, rates, order number. Only ids,
 * quantities and notes are read; everything else is looked up or computed here.
 *
 * Idempotent on `clientOrderId`: a replay (retry after a lost response, offline re-sync) returns
 * the original order with `replayed: true` and creates nothing.
 *
 * @param {{source:'qr'|'waiter', tableId:string, items:{menuItemId:string, variantId?:string, qty:number, note?:string}[],
 *          clientOrderId:string, tableNote?:string, actorId?:string}} input
 * @returns {Promise<{order: import('mongoose').Document, replayed: boolean}>}
 */
export async function createOrder({ source, tableId, items, clientOrderId, tableNote, actorId, guestEpoch, guestParty }) {
  const restaurantId = getTenantId();

  // 1. Idempotency first, before any other check, so a retry always gets its original answer.
  const existing = await Order.findOne({ clientOrderId });
  if (existing) return { order: replay(existing, { tableId, source, guestParty }), replayed: true };

  // 2. Preconditions.
  const restaurant = await loadRestaurant(restaurantId);
  if (restaurant.subscriptionStatus === 'suspended') throw forbidden('This restaurant is currently unavailable', 'ACCOUNT_SUSPENDED');
  if (restaurant.settings?.ordersEnabled === false) throw new AppError(409, 'ORDERS_DISABLED', 'This restaurant is not taking orders right now');

  if (restaurant.plan === 'free') {
    // D85. Counted inside the tenant context, so only this restaurant's orders; the (restaurantId, orderDate, orderNo) index serves it.
    const used = await Order.countDocuments({ orderDate: { $gte: monthStartOf() }, status: { $nin: ['rejected', 'cancelled'] } });
    if (used >= FREE_PLAN_MONTHLY_ORDERS) throw new AppError(409, 'PLAN_LIMIT', 'This restaurant has used its free orders for this month');
  }

  const table = await Table.findOne({ _id: tableId, isActive: true });
  if (!table) throw notFound();
  // Customer orders carry the token's guestEpoch. requireFreshTable checked it a moment ago; it is checked again here and
  // once more inside the transaction, so a party whose bill was paid while this request was in flight cannot land an
  // order in the NEXT party's session.
  const epochMatches = (t) => guestEpoch === undefined || (t.guestEpoch ?? 0) === guestEpoch;
  const staleToken = () => new AppError(401, 'TABLE_TOKEN_INVALID', 'This QR session is no longer valid, please scan the table QR again');
  if (!epochMatches(table)) throw staleToken();

  // 3. Lines: load from the menu IN THIS TENANT; client-supplied names/prices do not exist here.
  const lines = await buildLines(items);

  const totals = totalsFor(lines, restaurant);

  // 4. Session first (idempotent, race-safe on its own), then everything else atomically.
  const placedAt = new Date();
  // A takeaway guest is not in the room: whatever the restaurant's setting, a person at the counter accepts the order first (D98).
  const takeaway = table.kind === 'takeaway';
  const confirmNow = source === 'waiter' || (!takeaway && restaurant.settings?.requireWaiterConfirm === false);

  let order;
  for (let attempt = 1; ; attempt++) {
    // Takeaway: every order is its own bill, so the cashier takes payment per order; a dining table shares one session.
    const session = takeaway ? await openTakeawaySession(table._id, clientOrderId) : await openOrAttachSession(table._id);
    try {
      // Queued per restaurant: they all increment the same order counter (see utils/keyedQueue.js).
      let winner = null;
      await runSerially(`order-no:${restaurantId}`, async () => {
        // The same clientOrderId may have committed while this request waited its turn: answer it without a transaction.
        winner = await Order.findOne({ clientOrderId });
        if (winner) return;
        await mongoose.connection.transaction(async (txn) => {
          if (guestEpoch !== undefined) {
            const current = await Table.findOne({ _id: table._id }).select('guestEpoch').session(txn);
            if (!current || !epochMatches(current)) throw staleToken();
          }
          const orderNo = await nextOrderNo(dhakaDate(placedAt), { session: txn });
          [order] = await Order.create(
            [
              {
                tableId: table._id,
                sessionId: session._id,
                orderNo,
                source,
                status: confirmNow ? 'confirmed' : 'placed',
                ...(confirmNow && { confirmedAt: placedAt, ...(source === 'waiter' && actorId && { confirmedBy: actorId }) }),
                items: toOrderItems(lines, totals),
                etaMin: etaOf(lines),
                subtotal: totals.subtotal,
                vat: totals.vat,
                serviceCharge: totals.serviceCharge,
                discount: totals.discount,
                total: totals.total,
                vatPercentSnapshot: restaurant.vatPercent,
                serviceChargePercentSnapshot: restaurant.serviceChargePercent,
                clientOrderId,
                tableNote,
                ...(takeaway && guestParty && { guestParty }),
                placedAt,
              },
            ],
            { session: txn },
          );
          // Conditional on the session still being open: a payment may have closed it between
          // openOrAttachSession and now, and an order in a closed session could never be billed.
          // `orderIds.199` absent = fewer than 200 orders (the schema validator does not run on this raw update).
          const attached = await TableSession.updateOne(
            { _id: session._id, isOpen: true, 'orderIds.199': { $exists: false } },
            { $push: { orderIds: order._id } },
            { session: txn },
          );
          if (attached.modifiedCount !== 1) {
            // Still open but full, or closed under us? Only the second is a race worth retrying.
            if (await TableSession.exists({ _id: session._id, isOpen: true }).session(txn)) throw conflict('This table has too many orders, please ask the waiter', 'SESSION_FULL');
            throw new SessionClosedRace();
          }
          // A table that asked for the bill and then ordered more is no longer waiting to pay.
          await TableSession.updateOne({ _id: session._id, status: 'billing' }, { $set: { status: 'open' } }, { session: txn });
        });
      });
      if (winner) return { order: replay(winner, { tableId, source, guestParty }), replayed: true };
      break;
    } catch (e) {
      // The table's session closed under us: the transaction rolled back, so start over on a fresh session.
      if (e instanceof SessionClosedRace) {
        if (attempt >= MAX_SESSION_ATTEMPTS) throw conflict('The table changed while ordering, please try again');
        continue;
      }
      // Two requests with the same clientOrderId raced: the loser returns the winner's order.
      if (isDuplicateKey(e) && e.keyPattern?.clientOrderId !== undefined) {
        const winner = await Order.findOne({ clientOrderId });
        if (winner) return { order: replay(winner, { tableId, source, guestParty }), replayed: true };
      }
      throw e;
    }
  }

  // 5. After the commit: tell the floor. (Failures here never fail the request.)
  if (source === 'qr') emitOrderNew(restaurantId, order, table);
  if (confirmNow) emitOrderConfirmed(restaurantId, order, table);
  return { order, replayed: false };
}

/** A clientOrderId may only be replayed by the same table/source that created it. */
function replay(order, { tableId, source, guestParty }) {
  if (String(order.tableId) !== String(tableId) || order.source !== source || (order.guestParty && order.guestParty !== guestParty)) {
    throw conflict('This order id was already used for a different order', 'DUPLICATE');
  }
  return order;
}
