import mongoose from '../../config/mongoose.js';
import { env } from '../../config/env.js';
import { Restaurant } from '../../models/Restaurant.js';
import { Order } from '../../models/Order.js';
import { FREE_PLAN_MONTHLY_ORDERS, monthStartOf } from '../../utils/planLimits.js';
import { SubscriptionPayment } from '../../models/SubscriptionPayment.js';
import { AuditLog } from '../../models/AuditLog.js';
import { SUBSCRIPTION_PAYMENT_METHODS, SUBSCRIPTION_PAYMENT_STATUSES } from '../../models/enums.js';
import { getRunningOffer } from '../offers/offers.service.js';
import { getTenantId, runUnscoped } from '../../utils/tenantContext.js';
import { invalidateRestaurant } from '../../utils/accountGuard.js';
import { AppError, badRequest, notFound, unavailable } from '../../utils/errors.js';
import { groupDiscountPercent, groupMonthlyPaisa } from '../../utils/pricing.js';
import { groupOutlets } from '../outlets/outlets.service.js';

// Manual subscription payments (D67). The owner sends the monthly fee to the platform's bKash/Nagad number and submits the TrxID; the super admin
// matches it in the bKash/Nagad app and confirms or rejects. The app cannot verify a TrxID and moves no money. The amount is never taken from the client.

export const PERIOD_DAYS = 30;
const DAY_MS = 86_400_000;
const HISTORY = 20;

const isDuplicateKey = (e) => e?.code === 11000;
const pending = () => new AppError(409, 'PAYMENT_PENDING', 'The previous payment is still waiting to be checked');
const stateInvalid = () => new AppError(409, 'PAYMENT_STATE_INVALID', 'This payment has already been decided');
const notConfigured = () => unavailable('Subscription payments are not set up yet, please contact RestoQR', 'PAYMENTS_NOT_CONFIGURED');

/** What a restaurant owes right now: the running site offer's price, else the configured fee. `regularPaisa` is always the configured fee. */
export async function currentFee() {
  const regularPaisa = env.SUBSCRIPTION_FEE_PAISA;
  const offer = await getRunningOffer();
  return {
    amountPaisa: offer ? offer.offerPaisa : regularPaisa,
    regularPaisa,
    offer: offer ? { offerPaisa: offer.offerPaisa, endsAt: offer.endsAt } : null,
  };
}

// ---- owner (tenant context) -------------------------------------------------------------------------------------------------

/** The group's locations as the owner's group lookup sees them (suspended ones included, flagged by their status); `[]` when not a group owner. */
const ownGroup = (actor) => groupOutlets({ id: actor.id, restaurantId: getTenantId() }, { includeSuspended: true, groupOnly: true });
const sameId = (a, b) => String(a) === String(b);

/**
 * What renewing EVERY non-suspended location together costs (D76 package). Null when there are fewer than four of them: below that there is no
 * package, the owner just pays the plain sum.
 */
function packageOf(outlets, feePaisa) {
  const count = outlets.filter((o) => o.subscriptionStatus !== 'suspended').length;
  if (count < 4) return null;
  return { discountPercent: groupDiscountPercent(count), count, totalPaisa: groupMonthlyPaisa(feePaisa, count), plainTotalPaisa: feePaisa * count };
}

/** D85: this month's order count against the free limit; null on a paid plan (no limit). Must run inside the tenant context. */
async function freePlanUsage(restaurant) {
  if (restaurant.plan !== 'free') return null;
  const used = await Order.countDocuments({ orderDate: { $gte: monthStartOf() }, status: { $nin: ['rejected', 'cancelled'] } });
  return { orders: used, limit: FREE_PLAN_MONTHLY_ORDERS };
}

/**
 * The subscription page: status, fee, where to pay, the group's locations and the latest payments. Must run inside the tenant context.
 * `actor` is the signed-in owner ({ id }); the group is looked up from the user's own groupId, never from the request.
 */
export async function getOwnSubscription(actor) {
  const restaurant = await Restaurant.findById(getTenantId());
  if (!restaurant) throw notFound();
  const [fee, payments, outlets] = await Promise.all([
    currentFee(),
    SubscriptionPayment.find().sort({ createdAt: -1, _id: -1 }).limit(HISTORY),
    ownGroup(actor),
  ]);
  return {
    plan: restaurant.plan,
    subscriptionStatus: restaurant.subscriptionStatus,
    paidUntil: restaurant.paidUntil ?? null,
    usage: await freePlanUsage(restaurant),
    fee,
    payNumber: env.SUBSCRIPTION_PAY_NUMBER ?? null,
    methods: [...SUBSCRIPTION_PAYMENT_METHODS],
    periodDays: PERIOD_DAYS,
    outlets,
    package: packageOf(outlets, fee.amountPaisa),
    payments,
  };
}

/**
 * Which locations a submission renews. Omitted, or just the current restaurant: the current one (today's behaviour). Anything else needs a group
 * owner and every id must be a location of the caller's own group: an unknown id, another group's id and "not a group owner" are all the same plain
 * 404. A suspended location is refused (400). Returns the covered ids, what to store in `coversRestaurantIds` (nothing for the plain case), and
 * whether the choice is every non-suspended location of the group (the package condition).
 */
async function resolveCovered(actor, tenantId, requested) {
  if (!requested || (requested.length === 1 && sameId(requested[0], tenantId))) return { ids: [String(tenantId)], stored: [], coversAll: false };
  const outlets = await ownGroup(actor);
  const byId = new Map(outlets.map((o) => [String(o._id), o]));
  const chosen = requested.map((id) => byId.get(String(id)));
  if (chosen.some((o) => !o)) throw notFound();
  if (chosen.some((o) => o.subscriptionStatus === 'suspended')) {
    throw badRequest('Validation failed', 'VALIDATION_ERROR', [{ path: 'restaurantIds', message: 'a suspended location cannot be renewed' }]);
  }
  const picked = new Set(chosen.map((o) => String(o._id)));
  const coversAll = outlets.filter((o) => o.subscriptionStatus !== 'suspended').every((o) => picked.has(String(o._id)));
  return { ids: [...picked], stored: [...picked], coversAll };
}

/**
 * The owner reports a payment. Server-derived: the amount (the fee right now x the number of locations, with the package price when the payment
 * renews every non-suspended location of a group of four or more), the restaurant, the submitter. At most one pending per restaurant (as payer or
 * as a covered location) and a TrxID is unique on the whole platform; the TrxID and the payer's own pending are enforced by unique indexes, so two quick
 * taps or two restaurants cannot both win. Must run inside the tenant context.
 */
export async function submitPayment(actor, { method, trxId, senderNumber, restaurantIds }) {
  if (!env.SUBSCRIPTION_PAY_NUMBER) throw notConfigured();
  const restaurantId = getTenantId();
  const [fee, covered] = await Promise.all([currentFee(), resolveCovered(actor, restaurantId, restaurantIds)]);

  // Any covered location (or the payer) that already has a pending payment, as payer or as covered by someone else's. Across the group, so unscoped.
  const blocking = await runUnscoped(() =>
    SubscriptionPayment.exists({ status: 'pending', $or: [{ restaurantId: { $in: [restaurantId, ...covered.ids] } }, { coversRestaurantIds: { $in: covered.ids } }] }),
  );
  if (blocking) throw pending();

  const count = covered.ids.length;
  const expectedPaisa = covered.coversAll ? groupMonthlyPaisa(fee.amountPaisa, count) : fee.amountPaisa * count;
  let payment;
  try {
    await mongoose.connection.transaction(async (txn) => {
      [payment] = await SubscriptionPayment.create(
        [{ method, trxId, senderNumber, expectedPaisa, submittedBy: actor.id, ...(covered.stored.length && { coversRestaurantIds: covered.stored }) }],
        { session: txn },
      );
      await AuditLog.create(
        [
          {
            restaurantId,
            actorId: actor.id,
            ip: actor.ip,
            action: 'subscription.payment.submit',
            entity: 'subscription_payment',
            entityId: payment._id,
            after: { method, trxId, senderNumber, expectedPaisa, covers: covered.ids },
          },
        ],
        { session: txn },
      );
    });
  } catch (e) {
    if (isDuplicateKey(e)) {
      if (e.keyPattern?.trxId !== undefined) throw new AppError(409, 'DUPLICATE', 'This TrxID has already been used', { field: 'trxId' });
      throw pending(); // the {restaurantId, status: pending} index: a second submission raced the first
    }
    throw e;
  }
  return payment;
}

/**
 * The locations each payment covers, for the response mappers: one query for every restaurant named on the given payments. A payment without
 * `coversRestaurantIds` covers just its payer. Returns a Map of payment id -> [restaurant {_id, name, slug}] in the payment's own order; a restaurant
 * that no longer exists is left out. Restaurants are not a tenant collection, so this works from the owner's request as well as the super admin's.
 */
export async function coversOf(payments) {
  const idsOf = (p) => (p.coversRestaurantIds?.length ? p.coversRestaurantIds : [p.restaurantId]).map(String);
  const restaurants = await Restaurant.find({ _id: { $in: [...new Set(payments.flatMap(idsOf))] } })
    .select('name slug')
    .lean();
  const byId = new Map(restaurants.map((r) => [String(r._id), r]));
  return new Map(payments.map((p) => [String(p._id), idsOf(p).map((id) => byId.get(id)).filter(Boolean)]));
}

// ---- super admin (unscoped) -------------------------------------------------------------------------------------------------

/**
 * The review queue. `pending` is oldest first (the one waiting longest is on top); the other filters and `all` are newest first.
 * `counts` are over every restaurant and ignore the filters (they feed the tabs and the nav badge).
 */
export async function listPayments({ status, restaurantId, limit, cursor }) {
  const oldestFirst = status === 'pending';
  const filter = {
    ...(status !== 'all' && { status }),
    ...(restaurantId && { restaurantId }),
    ...(cursor && { _id: { [oldestFirst ? '$gt' : '$lt']: cursor } }),
  };
  const rows = await SubscriptionPayment.find(filter)
    .sort({ _id: oldestFirst ? 1 : -1 })
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const restaurants = await Restaurant.find({ _id: { $in: [...new Set(page.map((p) => String(p.restaurantId)))] } }).select('name slug');
  const byId = new Map(restaurants.map((r) => [String(r._id), r]));
  const grouped = await SubscriptionPayment.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
  const counts = Object.fromEntries(SUBSCRIPTION_PAYMENT_STATUSES.map((s) => [s, 0]));
  for (const g of grouped) if (g._id in counts) counts[g._id] = g.n;
  const covers = await coversOf(page);
  return {
    items: page.map((payment) => ({ payment, restaurant: byId.get(String(payment.restaurantId)) ?? null, covers: covers.get(String(payment._id)) })),
    nextCursor: rows.length > limit ? String(page[page.length - 1]._id) : null,
    counts,
  };
}

async function withRestaurant(payment) {
  const [restaurant, covers] = await Promise.all([Restaurant.findById(payment.restaurantId).select('name slug'), coversOf([payment])]);
  return { payment, restaurant, covers: covers.get(String(payment._id)) };
}

/**
 * Confirm a pending payment: one transaction flips it `pending -> confirmed` (a conditional update, so of two simultaneous decisions exactly one wins),
 * and for EACH covered location (just the payer when the payment names none, D76) moves `paidUntil` to max(now, its own paidUntil) + 30 days, turns
 * `past_due` into `active` (a `suspended` location stays suspended, a manual decision, but still gets its days) and writes one audit row.
 * The payment stores `periods` (one per location); its top-level period is the payer's, or the first covered location's when the payer is not covered.
 */
export async function confirmPayment(actor, id, ip) {
  const found = await SubscriptionPayment.findById(id);
  if (!found) throw notFound();
  if (found.status !== 'pending') throw stateInvalid();

  const now = new Date();
  const coveredIds = (found.coversRestaurantIds?.length ? found.coversRestaurantIds : [found.restaurantId]).map(String);
  await mongoose.connection.transaction(async (txn) => {
    const restaurants = await Restaurant.find({ _id: { $in: coveredIds } }).session(txn);
    const byId = new Map(restaurants.map((r) => [String(r._id), r]));
    if (coveredIds.some((rid) => !byId.has(rid))) throw notFound();

    const periods = coveredIds.map((rid) => {
      const { paidUntil } = byId.get(rid);
      const periodStart = paidUntil && paidUntil > now ? paidUntil : now;
      return { restaurantId: rid, periodStart, periodEnd: new Date(periodStart.getTime() + PERIOD_DAYS * DAY_MS) };
    });
    const main = periods.find((p) => sameId(p.restaurantId, found.restaurantId)) ?? periods[0];

    const decided = await SubscriptionPayment.updateOne(
      { _id: found._id, status: 'pending' },
      { $set: { status: 'confirmed', reviewedBy: actor.id, reviewedAt: now, periodStart: main.periodStart, periodEnd: main.periodEnd, periods } },
      { session: txn },
    );
    if (decided.modifiedCount !== 1) throw stateInvalid();

    const rows = [];
    for (const p of periods) {
      const restaurant = byId.get(String(p.restaurantId));
      await Restaurant.updateOne({ _id: restaurant._id }, { $set: { paidUntil: p.periodEnd } }, { session: txn });
      const revived = await Restaurant.updateOne({ _id: restaurant._id, subscriptionStatus: 'past_due' }, { $set: { subscriptionStatus: 'active' } }, { session: txn });
      rows.push({
        restaurantId: restaurant._id,
        actorId: actor.id,
        ip,
        action: 'subscription.payment.confirm',
        entity: 'subscription_payment',
        entityId: found._id,
        before: { paidUntil: restaurant.paidUntil ?? null, subscriptionStatus: restaurant.subscriptionStatus },
        after: {
          trxId: found.trxId,
          expectedPaisa: found.expectedPaisa,
          paidUntil: p.periodEnd,
          subscriptionStatus: revived.modifiedCount === 1 ? 'active' : restaurant.subscriptionStatus,
          ...(coveredIds.length > 1 && { locations: coveredIds.length }),
        },
      });
    }
    await AuditLog.create(rows, { session: txn, ordered: true }); // mongoose refuses a multi-document create inside a transaction without ordered: true
  });
  for (const rid of coveredIds) invalidateRestaurant(rid);
  return withRestaurant(await SubscriptionPayment.findById(found._id));
}

/** Reject a pending payment with a reason the owner will read. Same conditional update as confirm; audited. */
export async function rejectPayment(actor, id, reason, ip) {
  const found = await SubscriptionPayment.findById(id);
  if (!found) throw notFound();
  if (found.status !== 'pending') throw stateInvalid();

  await mongoose.connection.transaction(async (txn) => {
    const decided = await SubscriptionPayment.updateOne(
      { _id: found._id, status: 'pending' },
      { $set: { status: 'rejected', reviewedBy: actor.id, reviewedAt: new Date(), rejectReason: reason } },
      { session: txn },
    );
    if (decided.modifiedCount !== 1) throw stateInvalid();
    await AuditLog.create(
      [{ restaurantId: found.restaurantId, actorId: actor.id, ip, action: 'subscription.payment.reject', entity: 'subscription_payment', entityId: found._id, after: { trxId: found.trxId, expectedPaisa: found.expectedPaisa, reason } }],
      { session: txn },
    );
  });
  return withRestaurant(await SubscriptionPayment.findById(found._id));
}
