import { verifyTableToken } from '../modules/auth/tokens.js';
import { Table } from '../models/Table.js';
import { Restaurant } from '../models/Restaurant.js';
import { runUnscoped, runWithTenant } from '../utils/tenantContext.js';
import { AppError, forbidden } from '../utils/errors.js';

// Everything wrong with a table token looks the same to the customer: "scan the QR again".
const invalid = () => new AppError(401, 'TABLE_TOKEN_INVALID', 'This QR session is no longer valid, please scan the table QR again');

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

    const { table, restaurant } = await runUnscoped(async () => {
      const t = await Table.findById(payload.tableId);
      const r = t ? await Restaurant.findById(t.restaurantId).select('subscriptionStatus') : null;
      return { table: t, restaurant: r };
    });

    if (!table || !table.isActive || !restaurant) return next(invalid());
    // Token must belong to this table's restaurant (a forged/mismatched claim is rejected).
    if (String(table.restaurantId) !== payload.restaurantId) return next(invalid());
    // Regenerated QR: sessions issued before the rotation carry an older `rot` and are dead.
    if (payload.rot !== (table.qrRotatedAt?.getTime() ?? 0)) return next(invalid());
    if (restaurant.subscriptionStatus === 'suspended') {
      return next(forbidden('This restaurant is currently unavailable', 'ACCOUNT_SUSPENDED'));
    }

    req.table = { id: String(table._id), label: table.label, restaurantId: String(table.restaurantId) };
    return runWithTenant(table.restaurantId, () => next());
  } catch (err) {
    return next(err);
  }
}
