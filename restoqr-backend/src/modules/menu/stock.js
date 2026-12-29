import { MenuItem } from '../../models/MenuItem.js';
import { emitMenuUpdated } from './menu.events.js';

// Stock counts (D95). A dish may carry `stockQty` (null = not counted, the default). The count goes down when the waiter
// CONFIRMS an order (the same moment the order becomes real), never when a guest merely places one, so a rejected or
// cancelled-before-confirm order costs nothing. It never goes below 0 and never blocks an order by itself: the waiter's
// confirmation is the gate. At 0 the dish flips to sold out (`isAvailable:false`) so no new guest can add it.

const perDish = (lines) => {
  const qty = new Map();
  for (const l of lines) qty.set(String(l.menuItemId), (qty.get(String(l.menuItemId)) ?? 0) + l.qty);
  return qty;
};

/** Take a confirmed order's quantities off the counted dishes. Returns the ids that just ran out. */
export async function consumeStock(restaurantId, lines) {
  const soldOut = [];
  for (const [id, qty] of perDish(lines)) {
    // Three conditional updates, each atomic on its own: enough in stock; else clamp what is left to 0; then sell out.
    const taken = await MenuItem.updateOne({ _id: id, stockQty: { $gte: qty } }, { $inc: { stockQty: -qty } });
    if (taken.modifiedCount === 0) await MenuItem.updateOne({ _id: id, stockQty: { $gt: 0, $lt: qty } }, { $set: { stockQty: 0 } });
    const flipped = await MenuItem.updateOne({ _id: id, stockQty: 0, isAvailable: true }, { $set: { isAvailable: false } });
    if (flipped.modifiedCount === 1) soldOut.push(id);
  }
  if (soldOut.length) emitMenuUpdated(restaurantId, { itemIds: soldOut, isAvailable: false });
  return soldOut;
}

/** A confirmed order was cancelled by a manager: put its quantities back on the counted dishes. Availability stays the owner's call. */
export async function restoreStock(lines) {
  for (const [id, qty] of perDish(lines)) await MenuItem.updateOne({ _id: id, stockQty: { $ne: null } }, { $inc: { stockQty: qty } });
}
