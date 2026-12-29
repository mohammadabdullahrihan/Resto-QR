import { verifyTableToken } from '../modules/auth/tokens.js';
import { Table } from '../models/Table.js';
import { Restaurant } from '../models/Restaurant.js';
import { runUnscoped, runWithTenant } from '../utils/tenantContext.js';
import { AppError, forbidden } from '../utils/errors.js';

// Everything wrong with a table token looks the same to the customer: "scan the QR again".
const invalid = () => new AppError(401, 'TABLE_TOKEN_INVALID', 'This QR session is no longer valid, please scan the table QR again');

/**
 * Re-check a verified table-token payload against the database: table active, belongs to the claimed
 * restaurant, QR not rotated since the token was issued. Returns `{table, restaurant}`, the string
 * 'suspended' when the restaurant is suspended, or null when the session is no longer valid.
 */
export async function loadTableSession(payload) {
  const { table, restaurant } = await runUnscoped(async () => {
    const t = await Table.findById(payload.tableId);
    const r = t ? await Restaurant.findById(t.restaurantId).select('subscriptionStatus') : null;
    return { table: t, restaurant: r };
  });
  if (!table || !table.isActive || !restaurant) return null;
  // Token must belong to this table's restaurant (a forged/mismatched claim is rejected).
  if (String(table.restaurantId) !== payload.restaurantId) return null;
  // Regenerated QR: sessions issued before the rotation carry an older `rot` and are dead.
  if (payload.rot !== (table.qrRotatedAt?.getTime() ?? 0)) return null;
  if (restaurant.subscriptionStatus === 'suspended') return 'suspended';
  return { table, restaurant };
}

/**
 * Authenticates a customer by their table-session JWT (docs/02_AppFlow.md §3.4) and runs the rest
 * of the request in that restaurant's tenant context. The table and restaurant are re-checked on
 * EVERY call, so deactivating a table, rotating its QR or suspending the restaurant takes effect
 * immediately, not when the 4-hour token expires.
 */
export async function authenticateTable(req, _res, next) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return next(invalid());

    let payload;
    try {
      payload = verifyTableToken(header.slice(7));
    } catch {
      return next(invalid());
    }

    const session = await loadTableSession(payload);
    if (!session) return next(invalid());
    if (session === 'suspended') return next(forbidden('This restaurant is currently unavailable', 'ACCOUNT_SUSPENDED'));
    const { table } = session;

    // A token from before the table's last session closed (the previous party's) still reads, but `stale` blocks writes.
    const ge = payload.ge ?? 0;
    const epoch = table.guestEpoch ?? 0;
    const stale = ge !== epoch;
    const takeaway = table.kind === 'takeaway';
    // A takeaway token without its own visitor id (an old or forged one) is not a session.
    if (takeaway && !payload.pid) return next(invalid());
    req.table = { id: String(table._id), label: table.label, restaurantId: String(table.restaurantId), stale, ge, epoch, ...(takeaway && { takeaway: true, pid: payload.pid }) };
    return runWithTenant(table.restaurantId, () => next());
  } catch (err) {
    return next(err);
  }
}

authenticateTable.meta = { auth: 'table' }; // read by utils/routeTable.js (docs/api.md)

/**
 * Mount AFTER authenticateTable on every customer WRITE route (place order, cancel, call). A token issued
 * before the table's last session closed is refused with the usual "scan the QR again", so the next party
 * at the table cannot order with the previous party's token. Reads stay open.
 */
export function requireFreshTable(req, _res, next) {
  return next(req.table?.stale ? invalid() : undefined);
}
