import mongoose from '../../config/mongoose.js';
import { Order } from '../../models/Order.js';
import { MenuItem } from '../../models/MenuItem.js';
import { Table } from '../../models/Table.js';
import { Restaurant } from '../../models/Restaurant.js';
import { TableSession, openOrAttachSession } from '../../models/TableSession.js';
import { nextOrderNo } from '../../models/Counter.js';
import { computeTotals, unitPriceOf } from '../../utils/pricing.js';
import { dhakaDate } from '../../utils/time.js';
import { getTenantId } from '../../utils/tenantContext.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { emitOrderNew, emitOrderConfirmed } from './orders.events.js';

const isDuplicateKey = (e) => e?.code === 11000;
const invalid = (path, message) => badRequest('Validation failed', 'VALIDATION_ERROR', [{ path, message }]);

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
export async function createOrder({ source, tableId, items, clientOrderId, tableNote, actorId }) {
  const restaurantId = getTenantId();

  // 1. Idempotency first, before any other check, so a retry always gets its original answer.
  const existing = await Order.findOne({ clientOrderId });
  if (existing) return { order: replay(existing, { tableId, source }), replayed: true };

  // 2. Preconditions.
  const restaurant = await Restaurant.findById(restaurantId);
  if (!restaurant) throw notFound();
  if (restaurant.subscriptionStatus === 'suspended') throw forbidden('This restaurant is currently unavailable', 'ACCOUNT_SUSPENDED');
  if (restaurant.settings?.ordersEnabled === false) throw new AppError(409, 'ORDERS_DISABLED', 'This restaurant is not taking orders right now');

  const table = await Table.findOne({ _id: tableId, isActive: true });
  if (!table) throw notFound();

  // 3. Lines: load from the menu IN THIS TENANT; client-supplied names/prices do not exist here.
  const lines = await buildLines(items);

  let totals;
  try {
    totals = computeTotals(lines, restaurant.vatPercent, restaurant.serviceChargePercent);
  } catch (e) {
    if (e instanceof RangeError) throw badRequest(e.message, 'VALIDATION_ERROR');
    throw e;
  }

  // 4. Session first (idempotent, race-safe on its own), then everything else atomically.
  const session = await openOrAttachSession(table._id);
  const placedAt = new Date();
  const confirmNow = source === 'waiter' || restaurant.settings?.requireWaiterConfirm === false;

  let order;
  try {
    await mongoose.connection.transaction(async (txn) => {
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
            items: lines.map((l, i) => ({ ...l.snapshot, unitPrice: totals.lines[i].unitPrice, qty: totals.lines[i].qty, lineTotal: totals.lines[i].lineTotal })),
            subtotal: totals.subtotal,
            vat: totals.vat,
            serviceCharge: totals.serviceCharge,
            discount: totals.discount,
            total: totals.total,
            vatPercentSnapshot: restaurant.vatPercent,
            serviceChargePercentSnapshot: restaurant.serviceChargePercent,
            clientOrderId,
            tableNote,
            placedAt,
          },
        ],
        { session: txn },
      );
      await TableSession.updateOne({ _id: session._id }, { $push: { orderIds: order._id } }, { session: txn });
    });
  } catch (e) {
    // Two requests with the same clientOrderId raced: the loser returns the winner's order.
    if (isDuplicateKey(e) && e.keyPattern?.clientOrderId !== undefined) {
      const winner = await Order.findOne({ clientOrderId });
      if (winner) return { order: replay(winner, { tableId, source }), replayed: true };
    }
    throw e;
  }

  // 5. After the commit: tell the floor. (Failures here never fail the request.)
  if (source === 'qr') emitOrderNew(restaurantId, order, table);
  if (confirmNow) emitOrderConfirmed(restaurantId, order, table);
  return { order, replayed: false };
}

/** A clientOrderId may only be replayed by the same table/source that created it. */
function replay(order, { tableId, source }) {
  if (String(order.tableId) !== String(tableId) || order.source !== source) {
    throw conflict('This order id was already used for a different order', 'DUPLICATE');
  }
  return order;
}

async function buildLines(items) {
  const ids = [...new Set(items.map((i) => i.menuItemId))];
  const found = await MenuItem.find({ _id: { $in: ids } });
  const byId = new Map(found.map((m) => [String(m._id), m]));
  // Unknown id OR another restaurant's item: indistinguishable, 404.
  if (byId.size !== ids.length) throw notFound();

  const unavailable = ids.filter((id) => {
    const m = byId.get(id);
    return !m.isActive || !m.isAvailable;
  });
  if (unavailable.length) throw new AppError(409, 'ITEM_UNAVAILABLE', 'Some items are no longer available', { itemIds: unavailable });

  return items.map((line, i) => {
    const m = byId.get(line.menuItemId);
    let variant = null;
    if (line.variantId) {
      variant = m.variants.id(line.variantId);
      if (!variant) throw invalid(`items.${i}.variantId`, 'unknown variant for this item');
    }
    return {
      unitPrice: unitPriceOf(m.price, variant?.priceDelta ?? 0),
      qty: line.qty,
      snapshot: {
        menuItemId: m._id,
        nameSnapshot: m.nameBn,
        variantSnapshot: variant ? { name: variant.name, priceDelta: variant.priceDelta } : null,
        ...(line.note && { note: line.note }),
      },
    };
  });
}
