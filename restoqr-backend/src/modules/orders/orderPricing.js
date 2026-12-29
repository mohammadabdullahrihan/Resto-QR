import { MenuItem } from '../../models/MenuItem.js';
import { Restaurant } from '../../models/Restaurant.js';
import { computeTotals, unitPriceOf } from '../../utils/pricing.js';
import { AppError, badRequest, notFound } from '../../utils/errors.js';

const invalid = (path, message) => badRequest('Validation failed', 'VALIDATION_ERROR', [{ path, message }]);

/**
 * Turn the client's `[{menuItemId, variantId?, qty, note?}]` into priced, snapshotted lines.
 * Names and prices come from the menu of the CURRENT tenant, never from the caller.
 *
 * `reuse` (edit-before-confirm only): the order's existing lines. A requested line that matches an
 * existing one (same item and variant) keeps that line's original snapshot and price, so editing an
 * order never silently re-prices what the customer already saw, and is not blocked if that item has
 * since sold out. Only genuinely new lines are priced from the live menu and must be available.
 */
export async function buildLines(items, { reuse = [] } = {}) {
  const ids = [...new Set(items.map((i) => i.menuItemId))];
  const found = await MenuItem.find({ _id: { $in: ids } });
  const byId = new Map(found.map((m) => [String(m._id), m]));
  // Unknown id OR another restaurant's item: indistinguishable, 404.
  if (byId.size !== ids.length) throw notFound();

  const pool = reuse.map((line) => ({ line, used: false }));
  const unavailable = new Set();

  const lines = items.map((req, i) => {
    const menu = byId.get(req.menuItemId);
    let variant = null;
    if (req.variantId) {
      variant = menu.variants.id(req.variantId);
      if (!variant) throw invalid(`items.${i}.variantId`, 'unknown variant for this item');
    }
    const note = req.note ? { note: req.note } : {};

    const old = pool.find((p) => !p.used && String(p.line.menuItemId) === req.menuItemId && (p.line.variantSnapshot?.name ?? null) === (variant?.name ?? null));
    if (old) {
      old.used = true;
      const l = old.line;
      return {
        prepTimeMin: menu.prepTimeMin ?? null,
        unitPrice: l.unitPrice,
        qty: req.qty,
        snapshot: { _id: l._id, menuItemId: l.menuItemId, nameSnapshot: l.nameSnapshot, variantSnapshot: l.variantSnapshot ? { variantId: l.variantSnapshot.variantId, name: l.variantSnapshot.name, priceDelta: l.variantSnapshot.priceDelta } : null, status: l.status, ...note },
      };
    }

    if (!menu.isActive || !menu.isAvailable) unavailable.add(req.menuItemId);
    return {
      prepTimeMin: menu.prepTimeMin ?? null,
      unitPrice: unitPriceOf(menu.price, variant?.priceDelta ?? 0),
      qty: req.qty,
      snapshot: { menuItemId: menu._id, nameSnapshot: menu.nameBn, variantSnapshot: variant ? { variantId: variant._id, name: variant.name, priceDelta: variant.priceDelta } : null, ...note },
    };
  });

  if (unavailable.size) throw new AppError(409, 'ITEM_UNAVAILABLE', 'Some items are no longer available', { itemIds: [...unavailable] });
  return lines;
}

/** Totals for priced lines at the restaurant's CURRENT rates (a new order) or given rates (an edit). */
export function totalsFor(lines, { vatPercent, serviceChargePercent }) {
  try {
    return computeTotals(lines, vatPercent, serviceChargePercent);
  } catch (e) {
    if (e instanceof RangeError) throw badRequest(e.message, 'VALIDATION_ERROR');
    throw e;
  }
}

export async function loadRestaurant(restaurantId) {
  const restaurant = await Restaurant.findById(restaurantId);
  if (!restaurant) throw notFound();
  return restaurant;
}

/**
 * The guest's "ready in about N minutes": the longest preparation time among the ordered dishes (the kitchen cooks them side by side),
 * read from the menu at the moment of ordering. `null` when no dish has a preparation time.
 */
export const etaOf = (lines) => {
  const times = lines.map((l) => l.prepTimeMin).filter((n) => Number.isInteger(n) && n > 0);
  return times.length ? Math.max(...times) : null;
};

/** Order-line documents ready to store, from priced lines and their computed totals. */
export const toOrderItems = (lines, totals) =>
  lines.map((l, i) => ({ ...l.snapshot, unitPrice: totals.lines[i].unitPrice, qty: totals.lines[i].qty, lineTotal: totals.lines[i].lineTotal }));
