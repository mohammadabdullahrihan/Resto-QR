// Money helpers. All amounts are INTEGER PAISA (1 taka = 100 paisa) everywhere in the DB and API
// (docs/04_TRD.md §4). Never use floating point for money.
//
// !! Byte-identical copy lives at restoqr-frontend/src/lib/money.js (separate deploy roots).
// !! A frontend test fails on drift. Change both together. Keep this file free of imports.

/** Largest amount we ever store: far below 2^53 even after multiplying by basis points. */
export const MAX_PAISA = 1_000_000_000_000;

export const isPaisa = (n) => Number.isSafeInteger(n) && n >= 0 && n <= MAX_PAISA;

export function assertPaisa(n, label = 'amount') {
  if (!isPaisa(n)) throw new RangeError(`${label} must be an integer number of paisa between 0 and ${MAX_PAISA}`);
  return n;
}

/**
 * Parse a taka amount typed by a human ("120", "120.5", "1,200.50") into integer paisa,
 * using string maths only (no floats). Returns null if it is not a valid amount.
 */
export function toPaisa(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    input = String(input);
  }
  if (typeof input !== 'string') return null;
  const s = input.trim().replace(/,/g, '');
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0);
}

/** Plain decimal string: 12050 -> "120.50", 12000 -> "120.00". */
export function fromPaisa(paisa) {
  assertPaisa(paisa);
  const taka = Math.floor(paisa / 100);
  const rest = paisa % 100;
  return `${taka}.${String(rest).padStart(2, '0')}`;
}

/**
 * Display format (docs/03_UI_Spec.md §4): "৳" prefix, Western digits, no space, thousands
 * separator from 1,000 up (D81), paisa shown only when non-zero.
 *   12000 -> "৳120"   12050 -> "৳120.50"   1250000 -> "৳12,500"   150000 -> "৳1,500"   99900 -> "৳999"
 */
export function formatTaka(paisa) {
  assertPaisa(paisa);
  const taka = Math.floor(paisa / 100);
  const rest = paisa % 100;
  const whole = taka >= 1_000 ? String(taka).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : String(taka);
  return `৳${whole}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}
