// Small pure helpers for the subscription payment form (D67). The server validates the same rules again; these only keep the
// owner from sending a form that is certain to be rejected.

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const DAY_MS = 86_400_000;

/** TrxID as typed: upper case, no spaces. */
export const normalizeTrx = (value) => String(value ?? '').toUpperCase().replace(/\s+/g, '');
/** 8-12 letters or digits (A-Z, 0-9), the same as the API. */
export const isTrxId = (value) => /^[A-Z0-9]{8,12}$/.test(value);

/** A mobile number as typed: Bangla digits become Western, spaces and dashes go. */
export const normalizeSender = (value) =>
  String(value ?? '')
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/[\s-]+/g, '');
/** A Bangladeshi mobile number: 01XXXXXXXXX or +8801XXXXXXXXX. */
export const isBdMobile = (value) => /^(?:\+88)?01[3-9]\d{8}$/.test(value);

/** Whole days from `now` until `iso` (rounded up): 0 or less means it has passed. */
export const daysUntil = (iso, now = Date.now()) => Math.ceil((Date.parse(iso) - now) / DAY_MS);

/** 'never' (nothing confirmed yet) | 'expired' | 'soon' (7 days or less) | 'ok'. */
export function periodState(paidUntil, now = Date.now()) {
  if (!paidUntil) return 'never';
  const left = daysUntil(paidUntil, now);
  if (Date.parse(paidUntil) <= now) return 'expired';
  return left <= 7 ? 'soon' : 'ok';
}

// ---- group renewal (D76) --------------------------------------------------------------------
// `outlets` is `GET /subscription`'s list: [{ id, name, slug, subscriptionStatus, paidUntil, current }] ([] when the restaurant is not in a group).
// A selection is the list of ids the owner ticked. The server derives the amount and re-checks every id; these only drive the screen.

/** A suspended location cannot be renewed (the server answers 404 for it), so it is shown disabled and never ticked. */
export const isRenewable = (outlet) => outlet.subscriptionStatus !== 'suspended';

/** 'suspended' | 'never' | 'expired' | 'soon' (7 days or less) | 'ok': the state chip of one row. */
export const outletState = (outlet, now = Date.now()) => (isRenewable(outlet) ? periodState(outlet.paidUntil, now) : 'suspended');

/** Every location that can be renewed. */
export const allIds = (outlets) => outlets.filter(isRenewable).map((o) => o.id);
/** The renewable locations that are past due, have 7 days or less left, or never paid (nothing runs there at all). */
export const dueIds = (outlets, now = Date.now()) => outlets.filter((o) => isRenewable(o) && periodState(o.paidUntil, now) !== 'ok').map((o) => o.id);
/** Just the restaurant the owner is signed into (nothing when that one is suspended). */
export const currentIds = (outlets) => outlets.filter((o) => o.current && isRenewable(o)).map((o) => o.id);

/** The three quick choices by the key the buttons use: the ids each one ticks. */
export const quickIds = (choice, outlets, now = Date.now()) => ({ all: allIds, due: (list) => dueIds(list, now), current: currentIds })[choice](outlets);

/** Same ids, any order. */
export const sameIds = (a, b) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * What is ticked right now, as ids in the list's order. `picked` is null until the owner touches the list: then everything renewable is ticked
 * (so a list that arrives or changes later never starts empty); afterwards only what is still renewable.
 */
export const ticked = (outlets, picked) => (picked ? outlets.filter((o) => isRenewable(o) && picked.includes(o.id)).map((o) => o.id) : allIds(outlets));

/** The `restaurantIds` for the request: only when the choice is not exactly the current restaurant (the server then pays for just that one, as before). */
export function restaurantIdsFor(outlets, ids) {
  if (outlets.length < 2) return undefined;
  return sameIds(ids, outlets.filter((o) => o.current).map((o) => o.id)) ? undefined : ids;
}

/**
 * What renewing `ids` costs: the fee per location times the count, or `pkg.totalPaisa` (the package price, D76) when ALL renewable locations are
 * ticked and the server sent a package. `plain` is always the plain sum. The server computes the real amount the same way.
 */
export function renewalPrice(feePaisa, outlets, ids, pkg) {
  const plain = feePaisa * ids.length;
  const packageApplied = Boolean(pkg) && ids.length > 0 && sameIds(ids, allIds(outlets));
  return { count: ids.length, plain, total: packageApplied ? pkg.totalPaisa : plain, packageApplied };
}

/** What renewing every location together would save against paying them one by one (0 without a package). */
export const packageSaving = (pkg) => (pkg ? Math.max(pkg.plainTotalPaisa - pkg.totalPaisa, 0) : 0);
