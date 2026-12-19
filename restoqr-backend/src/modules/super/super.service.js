import crypto from 'node:crypto';
import mongoose from '../../config/mongoose.js';
import { Restaurant } from '../../models/Restaurant.js';
import { User } from '../../models/User.js';
import { Table } from '../../models/Table.js';
import { AuditLog } from '../../models/AuditLog.js';
import { RefreshToken } from '../../models/RefreshToken.js';
import { hashSecret } from '../auth/auth.service.js';
import { runUnscoped, runWithTenant } from '../../utils/tenantContext.js';
import { conflict, notFound } from '../../utils/errors.js';
import { invalidateRestaurant } from '../../utils/accountGuard.js';
import { dropRestaurant } from '../../sockets/emit.js';

const duplicate = (path, message) => conflict(message, 'DUPLICATE');

/** 16 url-safe chars, ~96 bits. Shown to the superadmin once; the owner must change it at first login. */
export const generateTemporaryPassword = () => crypto.randomBytes(12).toString('base64url');

/**
 * Restaurant + its first owner, atomically. Platform-level audit row (restaurantId null).
 * Returns the temporary password in plain text exactly once.
 */
export async function createRestaurant(actor, input, ip) {
  if (await Restaurant.exists({ slug: input.slug })) throw duplicate('slug', 'This restaurant code is already taken');
  if (await User.exists({ email: input.owner.email })) throw duplicate('owner.email', 'This email is already registered');

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashSecret(temporaryPassword);

  let restaurant;
  let owner;
  await mongoose.connection.transaction(async (session) => {
    [restaurant] = await Restaurant.create(
      [
        {
          name: input.name,
          slug: input.slug,
          vatPercent: input.vatPercent,
          serviceChargePercent: input.serviceChargePercent,
          plan: input.plan,
          phone: input.phone,
          address: input.address,
        },
      ],
      { session },
    );
    [owner] = await User.create(
      [
        {
          restaurantId: restaurant._id,
          name: input.owner.name,
          email: input.owner.email,
          passwordHash,
          role: 'owner',
          mustChangePassword: true,
        },
      ],
      { session },
    );
    await AuditLog.create(
      [{ restaurantId: null, actorId: actor.id, action: 'restaurant.create', entity: 'restaurant', entityId: restaurant._id, after: { name: restaurant.name, slug: restaurant.slug, plan: restaurant.plan }, ip }],
      { session },
    );
  });
  return { restaurant, owner, temporaryPassword };
}

export async function listRestaurants({ limit, cursor }) {
  const rows = await Restaurant.find(cursor ? { _id: { $lt: cursor } } : {})
    .sort({ _id: -1 })
    .limit(limit + 1);
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? String(items[items.length - 1]._id) : null };
}

export async function getRestaurantWithCounts(id) {
  const restaurant = await Restaurant.findById(id);
  if (!restaurant) throw notFound();
  // Scoped models are counted inside that restaurant's own tenant context.
  const counts = await runWithTenant(restaurant._id, async () => ({
    users: await User.countDocuments(),
    tables: await Table.countDocuments(),
  }));
  return { restaurant, counts };
}

export async function setSuspended(actor, id, suspended, ip) {
  const restaurant = await Restaurant.findById(id);
  if (!restaurant) throw notFound();
  const before = restaurant.subscriptionStatus;
  const after = suspended ? 'suspended' : 'active';
  if (before !== after) {
    restaurant.subscriptionStatus = after;
    await restaurant.save();
    await AuditLog.create({
      restaurantId: null,
      actorId: actor.id,
      action: suspended ? 'restaurant.suspend' : 'restaurant.unsuspend',
      entity: 'restaurant',
      entityId: restaurant._id,
      before: { subscriptionStatus: before },
      after: { subscriptionStatus: after },
      ip,
    });
  }
  if (suspended) {
    // End every session of that restaurant's staff: refresh tokens die now, access tokens at the
    // next request (account guard).
    const staff = await runUnscoped(() => User.find({ restaurantId: restaurant._id }).select('_id'));
    await RefreshToken.updateMany({ userId: { $in: staff.map((u) => u._id) }, revokedAt: null }, { revokedAt: new Date() });
  }
  invalidateRestaurant(restaurant._id);
  if (suspended) dropRestaurant(restaurant._id); // live screens stop receiving events at once
  return restaurant;
}
