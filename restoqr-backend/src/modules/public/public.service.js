import { Restaurant } from '../../models/Restaurant.js';
import { Table } from '../../models/Table.js';
import { Category } from '../../models/Category.js';
import { MenuItem } from '../../models/MenuItem.js';
import { toPublicRestaurant, toPublicTable, toPublicMenuItem, toCategory } from '../../models/dto.js';
import { runUnscoped, runWithTenant } from '../../utils/tenantContext.js';
import { notFound, forbidden } from '../../utils/errors.js';
import crypto from 'node:crypto';
import { signTableToken, verifyTableToken } from '../auth/tokens.js';

/**
 * Resolve a printed QR (slug + token) to its table and restaurant. The token is globally unique and
 * looked up unscoped; the slug must then match that table's restaurant. Every failure is the same
 * 404 so nothing can be probed (wrong slug, wrong token, inactive table, other restaurant).
 */
export async function resolveQr(slug, qrToken) {
  const found = await runUnscoped(async () => {
    const table = await Table.findOne({ qrToken });
    const restaurant = table ? await Restaurant.findOne({ slug: slug.toLowerCase() }) : null;
    return { table, restaurant };
  });
  const { table, restaurant } = found;
  if (!table || !restaurant || !table.isActive || String(table.restaurantId) !== String(restaurant._id)) throw notFound();
  if (restaurant.subscriptionStatus === 'suspended') throw forbidden('This restaurant is currently unavailable', 'ACCOUNT_SUSPENDED');
  return { table, restaurant };
}

/** Active categories that have at least one active item, each with its (sellable or sold-out) items. */
export function loadMenu(restaurantId) {
  return runWithTenant(restaurantId, async () => {
    const [categories, items] = await Promise.all([
      Category.find({ isActive: true }).sort({ sortOrder: 1, _id: 1 }),
      MenuItem.find({ isActive: true }).sort({ sortOrder: 1, _id: 1 }),
    ]);
    const byCategory = new Map();
    for (const i of items) {
      const key = String(i.categoryId);
      if (!byCategory.has(key)) byCategory.set(key, []);
      byCategory.get(key).push(toPublicMenuItem(i));
    }
    return categories
      .filter((c) => byCategory.has(String(c._id)))
      .map((c) => {
        const { id, nameBn, nameEn } = toCategory(c);
        return { id, nameBn, nameEn, items: byCategory.get(String(c._id)) };
      });
  });
}

export const newVisitorId = () => crypto.randomBytes(16).toString('base64url');

export const issueSession = (table, visitor) =>
  signTableToken({
    restaurantId: table.restaurantId,
    tableId: table._id,
    rot: table.qrRotatedAt?.getTime() ?? 0,
    ge: table.guestEpoch ?? 0,
    ...(table.kind === 'takeaway' && { pid: visitor ?? newVisitorId() }), // one visitor, not a shared table; the phone may bring its own id back (D98)
  });

/** The payload of `authorization` when it is a still-valid session for exactly this table, else null. */
export function validSession(authorization, table) {
  if (!authorization?.startsWith('Bearer ')) return null;
  try {
    const p = verifyTableToken(authorization.slice(7));
    const ok = (
      p.tableId === String(table._id) &&
      p.restaurantId === String(table.restaurantId) &&
      p.rot === (table.qrRotatedAt?.getTime() ?? 0) &&
      (table.kind !== 'takeaway' || !!p.pid) &&
      p.ge === (table.guestEpoch ?? 0) // a token from before the table's last session close is not reused: scanning again gets a new one
    );
    return ok ? p : null;
  } catch {
    return null;
  }
}

/** True when `authorization` carries a still-valid session for exactly this table. */
export const hasValidSession = (authorization, table) => validSession(authorization, table) !== null;

export async function buildEntry(slug, qrToken) {
  const { table, restaurant } = await resolveQr(slug, qrToken);
  const categories = await loadMenu(restaurant._id);
  return { table, restaurant, body: { restaurant: toPublicRestaurant(restaurant), table: toPublicTable(table), menu: { categories } } };
}
