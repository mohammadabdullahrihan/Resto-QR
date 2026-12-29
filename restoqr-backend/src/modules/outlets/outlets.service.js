import mongoose from '../../config/mongoose.js';
import { User } from '../../models/User.js';
import { Restaurant } from '../../models/Restaurant.js';
import { Category } from '../../models/Category.js';
import { MenuItem } from '../../models/MenuItem.js';
import { TableSession } from '../../models/TableSession.js';
import { AuditLog } from '../../models/AuditLog.js';
import { toOutletSummary, toOutletSales, toOutletToday } from '../../models/dto.js';
import { runUnscoped, runWithTenant } from '../../utils/tenantContext.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../../utils/errors.js';
import { invalidateUser } from '../../utils/accountGuard.js';
import { dhakaDate } from '../../utils/time.js';
import { dropUser } from '../../sockets/emit.js';
import { startSession } from '../auth/auth.service.js';
import { salesReport } from '../reports/reports.service.js';
import { emitMenuUpdated } from '../menu/menu.events.js';

// Outlet groups (D71). Every cross-tenant read in this file goes through runWithTenant(outletId), and `outletId` always comes from
// groupOutlets() below: the server-side lookup of the CALLER's own group (User.groupId <-> Restaurant.groupId). A restaurant id that
// arrives in a request body is only ever a selection that is checked against that lookup; it is never used as a tenant by itself.

export const MAX_OUTLETS = 50;
export const MAX_COPY_ITEMS = 500;

const invalid = (path, message) => badRequest('Validation failed', 'VALIDATION_ERROR', [{ path, message }]);
const sameId = (a, b) => String(a) === String(b);

/**
 * The restaurants the signed-in owner may reach, oldest first, at most MAX_OUTLETS: the current outlet plus every restaurant that
 * shares the owner's groupId. A stand-alone owner (no groupId) only has the current outlet. Suspended outlets are left out unless asked
 * for (only the switch needs them, to answer with the right error). Plain objects, not documents.
 * `groupOnly` (group renewal, D76): `[]` for anyone without a groupId, and the match is by groupId alone (no "current outlet" shortcut).
 */
export async function groupOutlets(user, { includeSuspended = false, groupOnly = false } = {}) {
  return runUnscoped(async () => {
    const me = await User.findById(user.id).select('groupId');
    if (groupOnly && !me?.groupId) return []; // D76: only a real group owner, and then only restaurants whose groupId equals the owner's
    const members = groupOnly ? [{ groupId: me.groupId }] : me?.groupId ? [{ _id: user.restaurantId }, { groupId: me.groupId }] : [{ _id: user.restaurantId }];
    return Restaurant.find({ $or: members, ...(!includeSuspended && { subscriptionStatus: { $ne: 'suspended' } }) })
      .sort({ _id: 1 })
      .limit(MAX_OUTLETS)
      .lean();
  });
}

export async function listOutlets(user) {
  const outlets = await groupOutlets(user);
  return outlets.map((r) => toOutletSummary(r, user.restaurantId));
}

/**
 * Move the owner into another outlet of the group and start a fresh session there, exactly like a login (new access token, new refresh
 * token). The user's own restaurantId is rewritten, so the token, the refresh path and the account guard all agree: the OLD access token
 * names the old outlet and is refused from the next request on (tenant_mismatch). Another device of the same owner is signed back in at
 * the new outlet on its next refresh. Switching to the current outlet changes nothing but still returns a fresh session.
 */
export async function switchOutlet(user, restaurantId, ip) {
  return runUnscoped(async () => {
    const outlets = await groupOutlets(user, { includeSuspended: true });
    const target = outlets.find((o) => sameId(o._id, restaurantId));
    if (!target) throw notFound(); // not in the caller's group: a plain 404, never 403
    if (target.subscriptionStatus === 'suspended') throw forbidden('This restaurant account is suspended', 'ACCOUNT_SUSPENDED');

    const me = await User.findById(user.id);
    if (!me || !me.isActive) throw unauthorized();

    if (!sameId(me.restaurantId, target._id)) {
      const from = outlets.find((o) => sameId(o._id, me.restaurantId));
      await mongoose.connection.transaction(async (session) => {
        await User.updateOne({ _id: me._id }, { restaurantId: target._id }, { session });
        // The row lives in the TARGET outlet's trail, so that outlet's owner screens show who arrived. Ids and names only.
        await AuditLog.create(
          [
            {
              restaurantId: target._id,
              actorId: me._id,
              action: 'auth.outlet_switch',
              entity: 'user',
              entityId: me._id,
              before: { restaurantId: String(me.restaurantId), name: from?.name ?? null },
              after: { restaurantId: String(target._id), name: target.name },
              ip,
            },
          ],
          { session },
        );
      });
      me.restaurantId = target._id;
      invalidateUser(me._id); // the account guard caches restaurantId for a moment: forget it NOW, or the old token would still pass
      dropUser(me._id); // live screens of the old outlet end; the app reconnects with the new token
    }
    return startSession(me);
  });
}

const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

/** Today's (Dhaka day) numbers of every outlet, each computed inside its own tenant by the one definition of "sales". */
export async function overview(user) {
  const outlets = await groupOutlets(user);
  const today = dhakaDate();
  const rows = await Promise.all(
    outlets.map((o) =>
      runWithTenant(o._id, async () => {
        const [sales, openTables] = await Promise.all([salesReport({ from: today, to: today }), TableSession.countDocuments({ isOpen: true })]);
        return toOutletToday(o, sales, openTables);
      }),
    ),
  );
  return {
    outlets: rows,
    totals: { orders: sum(rows, 'orders'), gross: sum(rows, 'gross'), refunds: sum(rows, 'refunds'), net: sum(rows, 'net'), openTables: sum(rows, 'openTables') },
  };
}

/** Sales of the whole group for a range of Dhaka days: totals, one row per outlet, and the per-day sum across outlets. */
export async function report(user, { from, to }) {
  const outlets = await groupOutlets(user);
  const sales = await Promise.all(outlets.map((o) => runWithTenant(o._id, () => salesReport({ from, to }))));
  const rows = outlets.map((o, i) => toOutletSales(o, sales[i]));

  const days = new Map();
  for (const s of sales) {
    for (const d of s.byDay) {
      const day = days.get(d.date) ?? { date: d.date, orders: 0, gross: 0, refunds: 0, net: 0 };
      day.orders += d.orders;
      day.gross += d.gross;
      day.refunds += d.refunds;
      day.net += d.net;
      days.set(d.date, day);
    }
  }
  const orders = sum(rows, 'orders');
  const gross = sum(rows, 'gross');
  return {
    from,
    to,
    totals: { orders, gross, refunds: sum(rows, 'refunds'), net: sum(rows, 'net'), averageOrder: orders ? Math.round(gross / orders) : 0 },
    outlets: rows,
    byDay: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

const nameKey = (s) => String(s).trim().toLowerCase();

/** What of a source menu item may be copied: every business field, but NO id and NO image (see copyMenu). */
function itemFields(i, categoryId, sortOrder) {
  return {
    categoryId,
    nameBn: i.nameBn,
    ...(i.nameEn != null && { nameEn: i.nameEn }),
    ...(i.descriptionBn != null && { descriptionBn: i.descriptionBn }),
    price: i.price,
    variants: (i.variants ?? []).map((v) => ({ name: v.name, priceDelta: v.priceDelta })),
    isAvailable: i.isAvailable !== false,
    isActive: i.isActive !== false,
    ...(i.prepTimeMin != null && { prepTimeMin: i.prepTimeMin }),
    tags: [...(i.tags ?? [])],
    allergens: [...(i.allergens ?? [])],
    sortOrder,
  };
}

/**
 * Copy another outlet's menu INTO the current one (the tenant of the token). Merge only, never deletes or overwrites:
 *  - a category with the same name (trimmed, case-insensitive) is reused, otherwise created after the existing ones;
 *  - an item is created only when the target category has no item of the same name; items keep their order, after the existing ones;
 *  - the picture is NOT copied: deleting an item removes its Cloudinary asset by publicId, so a shared reference would let one outlet
 *    delete the other's picture. Copies start without an image.
 * All writes are one transaction. The source is only read.
 */
export async function copyMenu(user, fromRestaurantId, ip) {
  const targetId = String(user.restaurantId);
  if (sameId(fromRestaurantId, targetId)) throw invalid('fromRestaurantId', 'cannot copy a menu onto itself');
  const source = (await groupOutlets(user)).find((o) => sameId(o._id, fromRestaurantId));
  if (!source) throw notFound(); // not in the caller's group (or suspended): a plain 404

  const { categories, items } = await runWithTenant(source._id, async () => {
    if ((await MenuItem.countDocuments()) > MAX_COPY_ITEMS) throw invalid('fromRestaurantId', `this menu has more than ${MAX_COPY_ITEMS} items`);
    const [cats, its] = await Promise.all([Category.find().sort({ sortOrder: 1, _id: 1 }).lean(), MenuItem.find().sort({ categoryId: 1, sortOrder: 1, _id: 1 }).lean()]);
    return { categories: cats, items: its };
  });

  const result = { categoriesCreated: 0, itemsCreated: 0, itemsSkipped: 0 };
  try {
    await runWithTenant(targetId, () =>
      mongoose.connection.transaction(async (session) => {
        result.categoriesCreated = 0; // the callback may run again after a transient error: start from zero
        result.itemsCreated = 0;
        result.itemsSkipped = 0;

        const existingCats = await Category.find().sort({ sortOrder: 1, _id: 1 }).session(session).lean();
        const existingItems = await MenuItem.find().select('categoryId nameBn sortOrder').session(session).lean();

        const catByName = new Map(existingCats.map((c) => [nameKey(c.nameBn), c._id]));
        let nextCatSort = existingCats.reduce((n, c) => Math.max(n, c.sortOrder), -1) + 1;
        const itemNames = new Set(existingItems.map((i) => `${i.categoryId}|${nameKey(i.nameBn)}`));
        const nextItemSort = new Map(); // target category id -> sortOrder for the next appended item
        for (const i of existingItems) nextItemSort.set(String(i.categoryId), Math.max(nextItemSort.get(String(i.categoryId)) ?? 0, i.sortOrder + 1));

        const targetCat = new Map(); // source category id -> target category id
        for (const c of categories) {
          let id = catByName.get(nameKey(c.nameBn));
          if (!id) {
            const [created] = await Category.create(
              [{ nameBn: c.nameBn, ...(c.nameEn != null && { nameEn: c.nameEn }), isActive: c.isActive !== false, sortOrder: nextCatSort++ }],
              { session },
            );
            id = created._id;
            catByName.set(nameKey(c.nameBn), id);
            result.categoriesCreated += 1;
          }
          targetCat.set(String(c._id), id);
        }

        const docs = [];
        for (const i of items) {
          const categoryId = targetCat.get(String(i.categoryId));
          const key = categoryId && `${categoryId}|${nameKey(i.nameBn)}`;
          if (!categoryId || itemNames.has(key)) {
            result.itemsSkipped += 1; // already there (same name, same category), or it points at a category that no longer exists
            continue;
          }
          itemNames.add(key);
          const sortOrder = nextItemSort.get(String(categoryId)) ?? 0;
          nextItemSort.set(String(categoryId), sortOrder + 1);
          docs.push(itemFields(i, categoryId, sortOrder));
        }
        if (docs.length) await MenuItem.insertMany(docs, { session });
        result.itemsCreated = docs.length;

        await AuditLog.create(
          [{ restaurantId: targetId, actorId: user.id, action: 'menu.copy', entity: 'menu', after: { fromName: source.name, ...result }, ip }],
          { session },
        );
      }),
    );
  } catch (e) {
    if (e?.code === 11000) throw conflict('The menu changed while it was being copied, try again', 'DUPLICATE');
    throw e;
  }

  if (result.categoriesCreated || result.itemsCreated) emitMenuUpdated(targetId);
  return { ...result };
}
