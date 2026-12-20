import { computeTotals, unitPriceOf } from '../../lib/pricing.js';

// docs/02 §4.3 W1: the age of a waiting order turns amber after 2 minutes and red after 5.
export const AGE_WARN_SECONDS = 120;
export const AGE_LATE_SECONDS = 300;

export const ageLevel = (seconds) => (seconds > AGE_LATE_SECONDS ? 'late' : seconds > AGE_WARN_SECONDS ? 'warn' : 'ok');

export const itemCount = (order) => order.items.reduce((n, i) => n + i.qty, 0);

/** docs/02 §3.1: the reasons a waiter may give when rejecting an order. */
export const REJECT_REASONS = ['out_of_stock', 'wrong_table', 'duplicate', 'kitchen_closed', 'other'];

// ---- editing an order before it is confirmed (W2) --------------------------------------------------
// A draft line is what the waiter edits: { key, menuItemId, variantId, name, variantName, unitPrice, qty, note, isNew }.
// The confirm API takes [{ menuItemId, variantId?, qty, note? }] and re-prices on the server: lines that match an
// existing one keep the price the customer saw; only added lines are priced from the live menu.

let seq = 0;
const nextKey = () => `l${++seq}`;

/** Lines of an order as a draft (variant ids are filled in later by `resolveVariants`). */
export const draftFromOrder = (order) =>
  order.items.map((i) => ({
    key: nextKey(),
    menuItemId: i.menuItemId,
    variantId: i.variant?.id ?? undefined, // orders placed before ids were stored carry only the name (see resolveVariants)
    name: i.name,
    variantName: i.variant?.name ?? null,
    unitPrice: i.unitPrice,
    qty: i.qty,
    note: i.note ?? '',
    isNew: false,
  }));

/**
 * A line with a variant needs its `variantId` to be sent back, but the order only stores the variant NAME, so it is
 * looked up in the menu. `ok` is false when that fails (menu not loaded, item or variant gone): a changed order could
 * not then be sent without silently dropping the variant, so editing stays locked.
 */
export function resolveVariants(lines, menuItems) {
  const byId = new Map((menuItems ?? []).map((m) => [m.id, m]));
  let ok = true;
  const out = lines.map((l) => {
    if (!l.variantName || l.variantId) return l;
    const variant = byId.get(l.menuItemId)?.variants.find((v) => v.name === l.variantName);
    if (!variant) {
      ok = false;
      return l;
    }
    return { ...l, variantId: variant.id };
  });
  return { lines: out, ok };
}

/** A line for an item picked from the menu (priced from the menu as the waiter sees it; the server re-prices). */
export function newLine(item, variant) {
  return {
    key: nextKey(),
    menuItemId: item.id,
    variantId: variant?.id,
    name: item.nameBn,
    variantName: variant?.name ?? null,
    unitPrice: unitPriceOf(item.price, variant?.priceDelta ?? 0),
    qty: 1,
    note: '',
    isNew: true,
  };
}

/** Add one more of the same item+variant if it is already there, else a new line. */
export function addToLines(lines, item, variant) {
  const same = lines.find((l) => l.menuItemId === item.id && (l.variantId ?? null) === (variant?.id ?? null));
  if (same) return lines.map((l) => (l === same ? { ...l, qty: Math.min(20, l.qty + 1) } : l));
  return [...lines, newLine(item, variant)];
}

export const toApiItems = (lines) =>
  lines.map((l) => ({ menuItemId: l.menuItemId, ...(l.variantId && { variantId: l.variantId }), qty: l.qty, ...(l.note.trim() && { note: l.note.trim() }) }));

/** Did the waiter change anything compared with the order as the server has it? */
export function isDirty(order, lines) {
  if (lines.length !== order.items.length) return true;
  return lines.some((l, i) => l.isNew || l.qty !== order.items[i].qty || l.note.trim() !== (order.items[i].note ?? '') || l.menuItemId !== order.items[i].menuItemId);
}

/** Display estimate of an edited order, at the order's own VAT/service rates (what the server uses). The server value wins. */
export function estimateTotals(lines, order) {
  if (!lines.length) return null;
  try {
    return computeTotals(lines, order.vatPercent, order.serviceChargePercent);
  } catch {
    return null;
  }
}
