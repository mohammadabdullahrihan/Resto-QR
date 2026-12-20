import { Restaurant } from '../../models/Restaurant.js';
import { AuditLog } from '../../models/AuditLog.js';
import { toFloorRestaurant } from '../../models/dto.js';
import { emitSafe } from '../../sockets/emit.js';
import { EVENTS, ROOMS } from '../../sockets/events.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { invalidateRestaurant } from '../../utils/accountGuard.js';

// Restaurant IS the tenant (no restaurantId path), so the id always comes from the verified token.
export async function getOwn(restaurantId) {
  const r = await Restaurant.findById(restaurantId);
  if (!r) throw notFound();
  return r;
}

const snapshot = (r) => ({
  name: r.name,
  phone: r.phone ?? null,
  address: r.address ?? null,
  vatPercent: r.vatPercent,
  serviceChargePercent: r.serviceChargePercent,
  requireWaiterConfirm: r.settings?.requireWaiterConfirm !== false,
  ordersEnabled: r.settings?.ordersEnabled !== false,
  logo: r.logo?.url ? { publicId: r.logo.publicId, url: r.logo.url, width: r.logo.width, height: r.logo.height } : null,
});

export async function updateOwn(req, input) {
  const restaurant = await getOwn(req.user.restaurantId);

  // Uploads are signed per restaurant under restoqr/{restaurantId}/…, so a logo must live there.
  if (input.logo && !new RegExp(`^restoqr/${restaurant._id}/logo/[A-Za-z0-9_-]{1,100}$`).test(input.logo.publicId)) {
    throw badRequest('Validation failed', 'VALIDATION_ERROR', [{ path: 'logo.publicId', message: 'must be one of this restaurant\'s uploads' }]);
  }

  const before = snapshot(restaurant);
  for (const key of ['name', 'phone', 'address', 'vatPercent', 'serviceChargePercent']) {
    if (input[key] !== undefined) restaurant[key] = input[key];
  }
  if (input.requireWaiterConfirm !== undefined) restaurant.settings.requireWaiterConfirm = input.requireWaiterConfirm;
  if (input.ordersEnabled !== undefined) restaurant.settings.ordersEnabled = input.ordersEnabled;
  if (input.logo !== undefined) restaurant.logo = input.logo ?? undefined;
  await restaurant.save();

  const after = snapshot(restaurant);
  const changed = Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  if (changed.length) {
    await AuditLog.create({
      restaurantId: restaurant._id,
      actorId: req.user.id,
      action: 'settings.update',
      entity: 'restaurant',
      entityId: restaurant._id,
      before: Object.fromEntries(changed.map((k) => [k, before[k]])),
      after: Object.fromEntries(changed.map((k) => [k, after[k]])),
      ip: req.ip,
    });
    invalidateRestaurant(restaurant._id);
    emitSafe(restaurant._id, ROOMS.ALL, EVENTS.SETTINGS_UPDATED, toFloorRestaurant(restaurant));
  }
  return restaurant;
}
