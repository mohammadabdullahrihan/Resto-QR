import crypto from 'node:crypto';
import mongoose from '../../config/mongoose.js';
import { Restaurant } from '../../models/Restaurant.js';
import { User } from '../../models/User.js';
import { Table } from '../../models/Table.js';
import { AuditLog } from '../../models/AuditLog.js';
import { RefreshToken } from '../../models/RefreshToken.js';
import { ApprovalAttempt } from '../../models/ApprovalAttempt.js';
import { Call } from '../../models/Call.js';
import { Category } from '../../models/Category.js';
import { Counter } from '../../models/Counter.js';
import { MenuItem } from '../../models/MenuItem.js';
import { Order } from '../../models/Order.js';
import { Payment } from '../../models/Payment.js';
import { Refund } from '../../models/Refund.js';
import { SubscriptionPayment } from '../../models/SubscriptionPayment.js';
import { TableSession } from '../../models/TableSession.js';
import { hashSecret } from '../auth/auth.service.js';
import { runUnscoped, runWithTenant } from '../../utils/tenantContext.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { invalidateRestaurant } from '../../utils/accountGuard.js';
import { dropRestaurant } from '../../sockets/emit.js';

const duplicate = (path, message) => conflict(message, 'DUPLICATE');
const MAX_GROUP_OUTLETS = 50; // same cap the owner's combined report applies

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

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_IDLE_ROWS = 200;

/**
 * D86: free restaurants nobody has used for `days` days, so the platform owner can look and delete them by hand (D82). A restaurant is a candidate only when
 * it is on the free plan, has never had a paid period, has no confirmed fee payment and is not part of an outlet group: exactly the ones D82 allows to delete.
 * Activity is the latest of: its newest order, its newest staff sign-in, the day it was created. Raw collection handles are used on purpose: this is a
 * platform-wide read across tenants (like deleteRestaurant), and only aggregates, never order or user data, leave this function. Longest idle first, at most 200.
 */
export async function listIdleRestaurants({ days = 60 } = {}, now = new Date()) {
  const cutoff = new Date(now.getTime() - days * DAY_MS);
  const candidates = await Restaurant.find({
    plan: 'free',
    $and: [{ $or: [{ paidUntil: null }, { paidUntil: { $exists: false } }] }, { $or: [{ groupId: null }, { groupId: { $exists: false } }] }],
    createdAt: { $lt: cutoff },
  }).select('name slug createdAt');
  if (candidates.length === 0) return [];
  const ids = candidates.map((r) => r._id);

  const [orders, logins, paid] = await Promise.all([
    Order.collection.aggregate([{ $match: { restaurantId: { $in: ids } } }, { $group: { _id: '$restaurantId', last: { $max: '$placedAt' }, count: { $sum: 1 } } }]).toArray(),
    User.collection.aggregate([{ $match: { restaurantId: { $in: ids } } }, { $group: { _id: '$restaurantId', last: { $max: '$lastLoginAt' } } }]).toArray(),
    SubscriptionPayment.collection.distinct('restaurantId', { restaurantId: { $in: ids }, status: 'confirmed' }),
  ]);
  const orderBy = new Map(orders.map((o) => [String(o._id), o]));
  const loginBy = new Map(logins.map((l) => [String(l._id), l.last]));
  const paidSet = new Set(paid.map(String));

  const rows = [];
  for (const r of candidates) {
    if (paidSet.has(String(r._id))) continue;
    const o = orderBy.get(String(r._id));
    const lastOrderAt = o?.last ?? null;
    const lastLoginAt = loginBy.get(String(r._id)) ?? null;
    const lastActivityAt = new Date(Math.max(r.createdAt.getTime(), lastOrderAt ? new Date(lastOrderAt).getTime() : 0, lastLoginAt ? new Date(lastLoginAt).getTime() : 0));
    if (lastActivityAt >= cutoff) continue;
    rows.push({ restaurant: r, lastOrderAt, lastLoginAt, lastActivityAt, orders: o?.count ?? 0, idleDays: Math.floor((now.getTime() - lastActivityAt.getTime()) / DAY_MS) });
  }
  return rows.sort((a, b) => b.idleDays - a.idleDays).slice(0, MAX_IDLE_ROWS);
}

/** The other restaurants of this one's outlet group (D71), oldest first; none for a stand-alone restaurant. The platform sees suspended ones too. */
export async function getOutletSiblings(restaurant) {
  if (!restaurant.groupId) return [];
  return Restaurant.find({ groupId: restaurant.groupId, _id: { $ne: restaurant._id } })
    .sort({ _id: 1 })
    .limit(MAX_GROUP_OUTLETS)
    .select('name slug')
    .lean();
}

/**
 * Add an outlet to an existing restaurant (D71), atomically: the new restaurant (VAT, service charge and plan copied from the source,
 * active, created by the admin) joins the source's group. The first outlet of a group starts it: groupId = the source's own _id, set on
 * the source and on its active owners. A third outlet reuses the group. The new outlet has no users: its owner switches in.
 * Platform-level audit row (restaurantId null).
 */
export async function createOutlet(actor, sourceId, input, ip) {
  const source = await Restaurant.findById(sourceId);
  if (!source) throw notFound();
  if (await Restaurant.exists({ slug: input.slug })) throw duplicate('slug', 'This restaurant code is already taken');
  const groupId = source.groupId ?? source._id;
  if (source.groupId && (await Restaurant.countDocuments({ groupId })) >= MAX_GROUP_OUTLETS) {
    throw badRequest('Validation failed', 'VALIDATION_ERROR', [{ path: 'id', message: `a group has at most ${MAX_GROUP_OUTLETS} outlets` }]);
  }

  let outlet;
  try {
    await mongoose.connection.transaction(async (session) => {
      [outlet] = await Restaurant.create(
        [
          {
            name: input.name,
            slug: input.slug,
            vatPercent: source.vatPercent,
            serviceChargePercent: source.serviceChargePercent,
            plan: source.plan,
            subscriptionStatus: 'active',
            createdVia: 'admin',
            phone: input.phone,
            address: input.address,
            groupId,
          },
        ],
        { session },
      );
      if (!source.groupId) await Restaurant.updateOne({ _id: source._id }, { groupId }, { session });
      await User.updateMany({ restaurantId: source._id, role: 'owner', isActive: true }, { groupId }, { session });
      await AuditLog.create(
        [{ restaurantId: null, actorId: actor.id, action: 'restaurant.outlet_create', entity: 'restaurant', entityId: outlet._id, after: { name: outlet.name, slug: outlet.slug, plan: outlet.plan, sourceId: String(source._id), sourceName: source.name }, ip }],
        { session },
      );
    });
  } catch (e) {
    if (e?.code === 11000) throw duplicate('slug', 'This restaurant code is already taken'); // lost a race for the same code
    throw e;
  }
  return outlet;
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

// Every collection that holds a restaurant's own data, in the order they are cleared (the restaurant record itself goes last).
const RESTAURANT_DATA = [Order, Payment, Refund, TableSession, Table, MenuItem, Category, Call, ApprovalAttempt, Counter, SubscriptionPayment, AuditLog];

/**
 * Delete a restaurant that never paid, with ALL of its data (D82): staff, menu, tables, orders, bills, refunds, its own audit log. For the
 * free sign-ups that stopped using the product, so their data does not sit there for ever. Refused (409 NOT_DELETABLE) when the restaurant
 * is part of an outlet group, has ever paid (a plan above free, a paid period, or a confirmed subscription payment): those are financial
 * records and are suspended, not erased. The superadmin must type the restaurant's code to confirm (VALIDATION_ERROR otherwise).
 * Not one transaction (a big restaurant would not fit in one); the steps are idempotent and the restaurant record goes last, so a failure
 * half-way is finished by running the delete again. Leaves one platform audit row (restaurantId null) with the counts. Uploaded pictures
 * are not touched here: the weekly clean-orphan-images job removes the ones nothing refers to any more.
 */
export async function deleteRestaurant(actor, id, confirmSlug, ip) {
  const restaurant = await Restaurant.findById(id);
  if (!restaurant) throw notFound();
  if (confirmSlug !== restaurant.slug) {
    throw badRequest('Validation failed', 'VALIDATION_ERROR', [{ path: 'confirmSlug', message: 'must be the restaurant code' }]);
  }
  if (restaurant.groupId) throw conflict('This restaurant is part of an outlet group, so it cannot be deleted', 'NOT_DELETABLE');
  const confirmedPayment = await runUnscoped(() => SubscriptionPayment.exists({ status: 'confirmed', $or: [{ restaurantId: restaurant._id }, { coversRestaurantIds: restaurant._id }] }));
  if (restaurant.plan !== 'free' || restaurant.paidUntil || confirmedPayment) {
    throw conflict('This restaurant has paid, so its records are kept: suspend it instead', 'NOT_DELETABLE');
  }

  const restaurantId = restaurant._id;
  // Stop everything that is running for it first: sign-ins end, live screens disconnect.
  const staff = await runUnscoped(() => User.find({ restaurantId }).select('_id'));
  await RefreshToken.deleteMany({ userId: { $in: staff.map((u) => u._id) } });
  invalidateRestaurant(restaurantId);
  dropRestaurant(restaurantId);

  // The collection handle skips the tenant filter and the audit log's no-delete guard: this is the one place that is meant to.
  const counts = {};
  for (const model of RESTAURANT_DATA) {
    counts[model.collection.collectionName] = (await model.collection.deleteMany({ restaurantId })).deletedCount;
  }
  counts.users = (await User.collection.deleteMany({ restaurantId })).deletedCount;
  await Restaurant.collection.deleteOne({ _id: restaurantId });

  await AuditLog.create({
    restaurantId: null,
    actorId: actor.id,
    action: 'restaurant.delete',
    entity: 'restaurant',
    entityId: restaurantId,
    before: { name: restaurant.name, slug: restaurant.slug, plan: restaurant.plan },
    after: { deleted: true, ...counts },
    ip,
  });
  return counts;
}
