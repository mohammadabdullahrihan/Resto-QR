// The one place order totals are computed (docs/04_TRD.md §4, docs/05_Schema.md §2.9).
// Server-side this is authoritative; the frontend copy is for display estimates only.
//
// All amounts are integer paisa. Percentages are converted to basis points (1 % = 100 bp) so the
// arithmetic stays in exact integers: VAT and service charge are each rounded HALF-UP on their own,
// computed on the subtotal (never on each other):
//     vat           = round_half_up(subtotal * vatBp / 10000)
//     serviceCharge = round_half_up(subtotal * serviceBp / 10000)
//     total         = subtotal + vat + serviceCharge - discount
//
// !! Byte-identical copy lives at restoqr-frontend/src/lib/pricing.js (separate deploy roots).
// !! A frontend test fails on drift. Change both together. Keep this file free of imports.
// Invalid input throws RangeError; the service layer maps it to a 400 VALIDATION_ERROR.

export const LIMITS = Object.freeze({
  maxLines: 30,
  maxQty: 20,
  minUnitPrice: 1,
  maxUnitPrice: 10_000_000, // ৳100,000.00 per unit
  maxPercent: 100,
});

const isInt = (n) => Number.isSafeInteger(n);

/** 5 -> 500, 7.5 -> 750, 12.25 -> 1225. Rejects negatives, > 100, and more than 2 decimals. */
export function percentToBasisPoints(percent) {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) throw new RangeError('percent must be a finite number');
  if (percent < 0 || percent > LIMITS.maxPercent) throw new RangeError(`percent must be between 0 and ${LIMITS.maxPercent}`);
  const bp = Math.round(percent * 100);
  if (Math.abs(bp - percent * 100) > 1e-9) throw new RangeError('percent supports at most 2 decimal places');
  return bp;
}

/** round_half_up(amount * bp / 10000) using integers only. */
export function applyBasisPoints(amount, bp) {
  return Math.floor((amount * bp + 5000) / 10000);
}

/** Price of one unit = base price + chosen variant delta (delta may be negative; result must stay >= 1). */
export function unitPriceOf(price, priceDelta = 0) {
  if (!isInt(price) || !isInt(priceDelta)) throw new RangeError('price and priceDelta must be integers (paisa)');
  const unit = price + priceDelta;
  if (unit < LIMITS.minUnitPrice || unit > LIMITS.maxUnitPrice) {
    throw new RangeError(`unit price must be between ${LIMITS.minUnitPrice} and ${LIMITS.maxUnitPrice} paisa`);
  }
  return unit;
}

/**
 * @param {{unitPrice:number, qty:number}[]} items
 * @param {number} vatPercent
 * @param {number} serviceChargePercent
 * @param {number} [discount=0] paisa (always 0 in the MVP; kept so the formula matches the schema)
 * @returns {{lines:{unitPrice:number, qty:number, lineTotal:number}[], subtotal:number, vat:number, serviceCharge:number, discount:number, total:number}}
 */
export function computeTotals(items, vatPercent = 0, serviceChargePercent = 0, discount = 0) {
  if (!Array.isArray(items) || items.length < 1 || items.length > LIMITS.maxLines) {
    throw new RangeError(`an order needs between 1 and ${LIMITS.maxLines} lines`);
  }
  const vatBp = percentToBasisPoints(vatPercent);
  const serviceBp = percentToBasisPoints(serviceChargePercent);

  let subtotal = 0;
  const lines = items.map((item) => {
    if (item === null || typeof item !== 'object') throw new RangeError('every line must be an object with unitPrice and qty');
    const { unitPrice, qty } = item;
    if (!isInt(unitPrice) || unitPrice < LIMITS.minUnitPrice || unitPrice > LIMITS.maxUnitPrice) {
      throw new RangeError(`unitPrice must be an integer between ${LIMITS.minUnitPrice} and ${LIMITS.maxUnitPrice} paisa`);
    }
    if (!isInt(qty) || qty < 1 || qty > LIMITS.maxQty) {
      throw new RangeError(`qty must be an integer between 1 and ${LIMITS.maxQty}`);
    }
    const lineTotal = unitPrice * qty;
    subtotal += lineTotal;
    return { unitPrice, qty, lineTotal };
  });

  if (!isInt(discount) || discount < 0) throw new RangeError('discount must be a non-negative integer (paisa)');

  const vat = applyBasisPoints(subtotal, vatBp);
  const serviceCharge = applyBasisPoints(subtotal, serviceBp);
  if (discount > subtotal + vat + serviceCharge) throw new RangeError('discount cannot exceed the order total');

  return { lines, subtotal, vat, serviceCharge, discount, total: subtotal + vat + serviceCharge - discount };
}

// ---- the platform's own subscription: a group renewed together (D76) --------------------------------------------------------------------------
// Every location pays the same monthly fee. When a group renews ALL its (non-suspended) locations in one payment and there are at least four of
// them, it gets a package price: a percentage off the sum, the result rounded to the nearest whole 100 taka. The tiers are the owner's to change;
// this function is the only place they live (the server charges with it, the public pricing page shows examples computed with it).
export const GROUP_DISCOUNT_TIERS = [
  { minLocations: 11, percent: 20 },
  { minLocations: 6, percent: 15 },
  { minLocations: 4, percent: 10 },
];

/** The discount percent for a group of `count` locations renewed together (0 below four). */
export function groupDiscountPercent(count) {
  return GROUP_DISCOUNT_TIERS.find((tier) => count >= tier.minLocations)?.percent ?? 0;
}

/**
 * The monthly price, in paisa, of `count` locations renewed together at `feePaisa` each. Under four locations there is no package: the plain sum.
 * From four: the sum less the tier's percent, rounded to the nearest 10 000 paisa (100 taka, half up) so a package price is a round number.
 */
export function groupMonthlyPaisa(feePaisa, count) {
  if (!isInt(feePaisa) || feePaisa < 1) throw new RangeError('feePaisa must be a positive integer (paisa)');
  if (!isInt(count) || count < 1) throw new RangeError('count must be a positive integer');
  const sum = feePaisa * count;
  const percent = groupDiscountPercent(count);
  if (percent === 0) return sum;
  return Math.floor((sum * (100 - percent)) / 100 / 10_000 + 0.5) * 10_000;
}
