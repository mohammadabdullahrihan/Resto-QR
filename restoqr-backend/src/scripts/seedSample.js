import fs from 'node:fs';
// `npm run seed:sample`: a believable restaurant to test with (see sampleData.js). Development only, idempotent.
//
// The restaurant, its people, menu and tables are written straight to the database. Everything that happened in the
// restaurant afterwards (ten days of orders, payments, a few refunds, and some orders that are still live today) is
// done through the real API of a throw-away in-process server, exactly as phones would do it, so every order, bill
// and payment is one the application itself accepted. Afterwards the timestamps of the past days are moved back in
// time with raw database writes, because "paid ten minutes ago" is not what a report for last Tuesday should show.
import http from 'node:http';
import crypto from 'node:crypto';
import mongoose from '../config/mongoose.js';
import { createApp } from '../app.js';
import { Restaurant } from '../models/Restaurant.js';
import { User } from '../models/User.js';
import { Category } from '../models/Category.js';
import { MenuItem } from '../models/MenuItem.js';
import { Table } from '../models/Table.js';
import { Order } from '../models/Order.js';
import { Payment } from '../models/Payment.js';
import { Refund } from '../models/Refund.js';
import { TableSession } from '../models/TableSession.js';
import { AuditLog } from '../models/AuditLog.js';
import { Counter } from '../models/Counter.js';
import { hashSecret } from '../modules/auth/auth.service.js';
import { runUnscoped, runWithTenant } from '../utils/tenantContext.js';
import { dhakaDate } from '../utils/time.js';
import { SAMPLE, SAMPLE_PASSWORD, SAMPLE_STAFF, SAMPLE_TABLES, SAMPLE_MENU } from './sampleData.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const oid = (id) => new mongoose.Types.ObjectId(String(id));

// A small deterministic random generator, so two machines get the same ten days.
function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  const pick = (arr) => arr[int(0, arr.length - 1)];
  const weighted = (arr, w) => {
    let r = next() * arr.reduce((s, x) => s + w(x), 0);
    for (const x of arr) if ((r -= w(x)) < 0) return x;
    return arr.at(-1);
  };
  return { next, int, pick, weighted, chance: (p) => next() < p };
}

// The sample restaurant is a paying one (D82): a paid plan and a month paid for, so the subscription page shows a running subscription, not "free, no payment yet".
const PAID = { plan: 'qr_kitchen', paidUntil: new Date(Date.now() + 21 * 24 * 60 * 60 * 1000) };

/** Create the restaurant, people, menu and tables. Returns null when the restaurant already exists. */
async function createFoundation({ staff, password, photos }) {
  return runUnscoped(async () => {
    if (await Restaurant.exists({ slug: SAMPLE.slug })) return null;
    const restaurant = await Restaurant.create({ name: SAMPLE.name, slug: SAMPLE.slug, vatPercent: SAMPLE.vatPercent, serviceChargePercent: SAMPLE.serviceChargePercent, phone: SAMPLE.phone, address: SAMPLE.address, ...PAID });
    const out = { restaurant, users: {}, items: [], tables: [] };
    try {
      await runWithTenant(restaurant._id, async () => {
      for (const s of staff) {
        const user = await User.create({
          name: s.name,
          role: s.role,
          ...(s.email && { email: s.email, passwordHash: await hashSecret(password) }),
          ...((s.pin || s.approvalPin) && { pinHash: await hashSecret(s.pin ?? s.approvalPin) }),
        });
        (out.users[s.role] ??= []).push({ ...s, id: String(user._id) });
      }
      for (const [i, group] of SAMPLE_MENU.entries()) {
        const category = await Category.create({ nameBn: group.nameBn, nameEn: group.nameEn, sortOrder: i });
        for (const [j, { popular = 1, ...item }] of group.items.entries()) {
          const doc = await MenuItem.create({ ...item, ...(photos && photoFor(item) && { image: photoFor(item) }), categoryId: category._id, sortOrder: j });
          out.items.push({ id: String(doc._id), nameBn: doc.nameBn, popular, available: doc.isAvailable !== false, variants: (doc.variants ?? []).map((v) => ({ id: String(v._id), name: v.name })) });
        }
      }
      for (const t of SAMPLE_TABLES) {
        const doc = await Table.create(t);
        out.tables.push({ id: String(doc._id), label: doc.label, qrToken: doc.qrToken });
      }
      });
    } catch (e) {
      await removeSample(restaurant._id).catch(() => {}); // never leave a half-built restaurant that blocks the next run
      throw e;
    }
    return out;
  });
}

/** Delete the sample restaurant and everything it owns (scripts/seed-sample-live.js --remove). Returns true when there was one. */
export async function removeSampleRestaurant() {
  const existing = await runUnscoped(() => Restaurant.findOne({ slug: SAMPLE.slug }));
  if (!existing) return false;
  await removeSample(existing._id);
  return true;
}

/** Remove everything the sample restaurant owns, so a half-finished run does not leave a restaurant that blocks the next one. */
async function removeSample(restaurantId) {
  const db = mongoose.connection.db;
  for (const { name } of await db.listCollections().toArray()) {
    if (name === 'restaurants') await db.collection(name).deleteOne({ _id: restaurantId });
    else await db.collection(name).deleteMany({ restaurantId });
  }
}

// Sample dish photos: restoqr-frontend/public/sample-dishes (CC0 stock photos, credits next to them), served by the web app itself at
// /sample-dishes/ (Vite in development, the site in production). Missing folder or file = the dish simply has no photo.
let PHOTOS = {};
try {
  PHOTOS = JSON.parse(fs.readFileSync(new URL('../../../restoqr-frontend/public/sample-dishes/map.json', import.meta.url), 'utf8'));
} catch {
  /* no photos available */
}
const photoFor = (item) => (PHOTOS[item.nameEn] ? { publicId: `sample/${PHOTOS[item.nameEn]}`, url: `/sample-dishes/${PHOTOS[item.nameEn]}`, width: 800, height: 600 } : null);

// `live` is for scripts/seed-sample-live.js only: it writes to a real (hosted) database, so the caller must pass its own
// strong `password` and `staff` list (random PINs); the public sample password is never used there.
export async function seedSampleRestaurant({ days = 10, seed = 20261220, reset = false, log = () => {}, live = false, password = SAMPLE_PASSWORD, staff = SAMPLE_STAFF } = {}) {
  if (process.env.NODE_ENV === 'production') throw new Error('The sample restaurant is for development only.');
  if (live && (password === SAMPLE_PASSWORD || staff === SAMPLE_STAFF)) throw new Error('A live sample needs its own password and PINs.');
  if (reset) {
    const existing = await runUnscoped(() => Restaurant.findOne({ slug: SAMPLE.slug }));
    if (existing) {
      await removeSample(existing._id);
      log(`Removed the existing "${SAMPLE.slug}" restaurant.`);
    }
  }
  process.env.RATE_LIMIT_OFF = '1'; // ~1,000 requests in a few seconds; the limiter exists to stop strangers, not the seed
  const base = await createFoundation({ staff, password, photos: true });
  if (!base) return { created: false };
  log(`Created ${SAMPLE.name}: ${base.items.length} dishes, ${base.tables.length} tables, ${staff.length} people. Replaying ${days} days of trade…`);

  const server = http.createServer(createApp());
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const root = `http://127.0.0.1:${server.address().port}/api/v1`;
  const R = rng(seed);

  const api = async (token, method, path, body) => {
    const res = await fetch(root + path, { method: method.toUpperCase(), headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  const ok = (res, status, what) => {
    if (res.status !== status) throw new Error(`${what}: expected ${status}, got ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  };

  try {
    const tok = {};
    for (const role of ['owner', 'manager', 'cashier']) {
      const s = base.users[role][0];
      tok[role] = ok(await api(null, 'post', '/auth/login', { email: s.email, password }), 200, `login ${role}`).accessToken;
    }
    tok.waiters = [];
    for (const s of base.users.waiter) tok.waiters.push(ok(await api(null, 'post', '/auth/pin-login', { restaurantSlug: SAMPLE.slug, pin: s.pin }), 200, 'login waiter').accessToken);
    tok.kitchen = ok(await api(null, 'post', '/auth/pin-login', { restaurantSlug: SAMPLE.slug, pin: base.users.kitchen[0].pin }), 200, 'login kitchen').accessToken;
    const managerId = base.users.manager[0].id;
    const managerPin = base.users.manager[0].approvalPin;

    const orderable = base.items.filter((i) => i.available);
    const tableByLabel = Object.fromEntries(base.tables.map((t) => [t.label, t]));
    const chooseLines = () => {
      const lines = [];
      const n = R.int(1, 4);
      while (lines.length < n) {
        const it = R.weighted(orderable, (x) => x.popular);
        if (lines.some((l) => l.menuItemId === it.id)) continue;
        lines.push({ menuItemId: it.id, ...(it.variants.length && { variantId: R.pick(it.variants).id }), qty: /পানি|কোমল|চা|শরবত|লাচ্ছি|বোরহানি/.test(it.nameBn) ? R.int(1, 4) : R.int(1, 2), ...(R.chance(0.08) && { note: R.pick(['ঝাল কম', 'ঝাল বেশি', 'পেঁয়াজ ছাড়া', 'আগে দিন']) }) });
      }
      return lines;
    };
    const waiter = () => R.pick(tok.waiters);
    const guestFor = async (table) => ok(await api(null, 'get', `/public/r/${SAMPLE.slug}/t/${table.qrToken}`), 200, 'QR entry').sessionToken;

    /** Place one order the way a customer (qr) or a waiter would. */
    const place = async (table, viaWaiter) => {
      const clientOrderId = crypto.randomUUID();
      if (viaWaiter) return ok(await api(waiter(), 'post', '/orders', { clientOrderId, tableId: table.id, items: chooseLines() }), 201, 'waiter order').order;
      const guest = await guestFor(table);
      return { ...ok(await api(guest, 'post', '/public/orders', { clientOrderId, items: chooseLines() }), 201, 'customer order').order, guest };
    };
    const advance = async (order, to) => {
      // placed -> confirmed (waiter) -> preparing, ready (kitchen) -> served (waiter)
      const steps = ['confirmed', 'preparing', 'ready', 'served'];
      for (const step of steps.slice(order.status === 'confirmed' ? 1 : 0, steps.indexOf(to) + 1)) {
        if (step === 'confirmed') ok(await api(waiter(), 'patch', `/orders/${order.id}/confirm`, {}), 200, 'confirm');
        else ok(await api(step === 'served' ? waiter() : tok.kitchen, 'patch', `/orders/${order.id}/status`, { status: step }), 200, step);
      }
    };

    // ---------------- ten days of trade ----------------
    const parties = [];
    const todayDhaka = dhakaDate();
    const dayStart = (n) => Date.parse(`${dhakaDate(new Date(Date.now() - n * DAY))}T00:00:00Z`) - 6 * HOUR; // midnight Dhaka, n days ago
    let trx = 0;
    for (let back = days; back >= 1; back--) {
      const start = dayStart(back);
      const weekday = new Date(start + 6 * HOUR + 12 * HOUR).getUTCDay(); // Friday and Saturday are the busy days
      const count = weekday === 5 || weekday === 6 ? R.int(12, 16) : R.int(7, 11);
      const times = Array.from({ length: count }, () => (R.chance(0.42) ? R.int(12 * 60 + 30, 14 * 60 + 45) : R.int(19 * 60, 22 * 60 + 15))).sort((a, b) => a - b);
      for (const minute of times) {
        const table = R.pick(base.tables);
        const when = start + minute * MIN;
        const orderCount = R.chance(0.22) ? 2 : 1;
        const rec = { when, orders: [], tableId: table.id };
        const o1 = await place(table, R.chance(0.2));
        const dud = R.chance(0.05); // a rejected one: the waiter saw it was a mistake
        rec.sessionId = o1.sessionId;
        if (dud && o1.status === 'placed') {
          ok(await api(waiter(), 'patch', `/orders/${o1.id}/reject`, { reasonCode: R.pick(['out_of_stock', 'wrong_table', 'duplicate']) }), 200, 'reject');
          rec.orders.push({ id: o1.id, offset: 0, outcome: 'rejected' });
          parties.push(rec);
          // The table is cleared: close the session the rejected order opened, so the next party gets a fresh one.
          const stored = await Order.collection.findOne({ _id: oid(o1.id) }, { projection: { sessionId: 1 } });
          await TableSession.collection.updateOne({ _id: stored.sessionId }, { $set: { status: 'closed', isOpen: false, closedAt: new Date() } });
          continue;
        }
        await advance(o1, 'served');
        rec.orders.push({ id: o1.id, offset: 0, outcome: 'paid', total: o1.total });
        if (orderCount === 2) {
          const o2 = await place(table, R.chance(0.2));
          await advance(o2, 'served');
          rec.orders.push({ id: o2.id, offset: R.int(20, 35), outcome: 'paid', total: o2.total });
        }
        const sessionId = (await api(tok.cashier, 'get', '/sessions', undefined)).body.items.find((s) => s.tableId === table.id)?.id ?? rec.sessionId;
        rec.sessionId = sessionId;
        ok(await api(tok.cashier, 'post', `/sessions/${sessionId}/bill`), 200, 'bill');
        const total = rec.orders.reduce((s, o) => s + o.total, 0);
        const method = R.weighted(['cash', 'bkash', 'nagad', 'card'], (m) => ({ cash: 60, bkash: 22, nagad: 8, card: 10 })[m]);
        const pay = {
          sessionId,
          orderIds: rec.orders.map((o) => o.id),
          method,
          idempotencyKey: crypto.randomUUID(),
          ...(method === 'cash' && { tendered: Math.ceil(total / 5000) * 5000 }),
          ...(['bkash', 'nagad'].includes(method) && { trxId: `${method === 'bkash' ? 'BK' : 'NG'}${String(++trx).padStart(3, '0')}${crypto.randomBytes(3).toString('hex').toUpperCase()}` }),
        };
        const payment = ok(await api(tok.cashier, 'post', '/payments', pay), 201, 'payment').payment;
        rec.paymentId = payment.id;
        if (R.chance(0.04)) {
          const target = rec.orders[0];
          const amount = Math.min(target.total, R.pick([5000, 9000, 14000]));
          const refund = ok(await api(tok.cashier, 'post', '/refunds', { paymentId: payment.id, orderId: target.id, amount, reasonCode: R.pick(['quality_issue', 'wrong_item', 'long_wait']) }), 201, 'refund').refund;
          ok(await api(tok.cashier, 'patch', `/refunds/${refund.id}/approve`, { approverId: managerId, pin: managerPin }), 200, 'approve refund');
          rec.refundId = refund.id;
        }
        parties.push(rec);
      }
    }

    // ---------------- right now: orders in every state, so each screen has something to show ----------------
    const live = [];
    const liveAt = async (label, to, { waiterOrder = false, bill = false } = {}) => {
      const table = tableByLabel[label];
      const order = await place(table, waiterOrder);
      if (to !== 'placed') await advance(order, to);
      if (bill) {
        const sessionId = (await api(tok.cashier, 'get', '/sessions')).body.items.find((s) => s.tableId === table.id).id;
        ok(await api(tok.cashier, 'post', `/sessions/${sessionId}/bill`), 200, 'bill');
      }
      live.push(order.id);
      return { table, order };
    };
    await liveAt('7', 'placed');
    await liveAt('8', 'placed');
    const t9 = await liveAt('9', 'placed');
    await liveAt('K1', 'confirmed');
    await liveAt('K2', 'preparing');
    await liveAt('5', 'ready');
    await liveAt('4', 'served');
    const t10 = await liveAt('10', 'served', { bill: true });
    ok(await api(t9.order.guest, 'post', '/public/calls', { type: 'waiter' }), 201, 'waiter call');
    ok(await api(t10.order.guest, 'post', '/public/calls', { type: 'bill' }), 201, 'bill call');

    // ---------------- move the past into the past ----------------
    const restaurantId = base.restaurant._id;
    const ts = (n) => new Date(n);
    const stamps = [];
    for (const p of parties) {
      // The customer-facing order has no session id; read it from the stored order.
      p.sessionId = String((await Order.collection.findOne({ _id: oid(p.orders[0].id) }, { projection: { sessionId: 1 } })).sessionId);
      for (const o of p.orders) {
        const placed = p.when + o.offset * MIN;
        const confirmed = placed + R.int(1, 3) * MIN;
        const set = { placedAt: ts(placed), createdAt: ts(placed), orderDate: dhakaDate(ts(placed)) };
        if (o.outcome === 'rejected') Object.assign(set, { rejectedAt: ts(confirmed), updatedAt: ts(confirmed) });
        else {
          const preparing = confirmed + R.int(1, 4) * MIN;
          const ready = preparing + R.int(8, 22) * MIN;
          const served = ready + R.int(2, 6) * MIN;
          o.servedAt = served;
          Object.assign(set, { confirmedAt: ts(confirmed), preparingAt: ts(preparing), readyAt: ts(ready), servedAt: ts(served), updatedAt: ts(served) });
        }
        stamps.push({ id: o.id, placed, set });
      }
      if (p.paymentId) {
        const paid = Math.max(...p.orders.map((o) => o.servedAt)) + R.int(15, 45) * MIN;
        p.paidAt = paid;
        const firstPlaced = p.when;
        await Payment.collection.updateOne({ _id: oid(p.paymentId) }, { $set: { paidAt: ts(paid), createdAt: ts(paid), updatedAt: ts(paid) } });
        await Order.collection.updateMany({ _id: { $in: p.orders.map((o) => oid(o.id)) } }, { $set: { paidAt: ts(paid), updatedAt: ts(paid) } });
        await TableSession.collection.updateOne({ _id: oid(p.sessionId) }, { $set: { openedAt: ts(firstPlaced), closedAt: ts(paid), createdAt: ts(firstPlaced), updatedAt: ts(paid) } });
        const entityIds = [oid(p.paymentId), oid(p.sessionId), ...p.orders.map((o) => oid(o.id))];
        if (p.refundId) {
          const decided = paid + R.int(10, 30) * MIN;
          await Refund.collection.updateOne({ _id: oid(p.refundId) }, { $set: { createdAt: ts(paid + 5 * MIN), decidedAt: ts(decided), updatedAt: ts(decided) } });
          await AuditLog.collection.updateMany({ entityId: oid(p.refundId) }, { $set: { createdAt: ts(decided) } });
        }
        await AuditLog.collection.updateMany({ entityId: { $in: entityIds } }, { $set: { createdAt: ts(paid) } });
      } else {
        await TableSession.collection.updateOne({ _id: oid(p.sessionId) }, { $set: { openedAt: ts(p.when), closedAt: ts(p.when + 30 * MIN), status: 'closed', isOpen: false, createdAt: ts(p.when), updatedAt: ts(p.when + 30 * MIN) } });
      }
    }

    // Order numbers restart every Dhaka day: renumber everything (past and live) in time order, in two passes so
    // the unique (day, number) index is never violated half way.
    const liveDocs = await Order.collection.find({ _id: { $in: live.map(oid) } }, { projection: { placedAt: 1 } }).toArray();
    const all = [...stamps.map((s) => ({ id: s.id, placed: s.placed, set: s.set })), ...liveDocs.map((d) => ({ id: String(d._id), placed: d.placedAt.getTime(), set: {} }))].sort((a, b) => a.placed - b.placed);
    for (const [i, a] of all.entries()) await Order.collection.updateOne({ _id: oid(a.id) }, { $set: { orderNo: 1_000_000 + i } });
    const perDay = new Map();
    for (const a of all) {
      const day = a.set.orderDate ?? dhakaDate(new Date(a.placed));
      const n = (perDay.get(day) ?? 0) + 1;
      perDay.set(day, n);
      await Order.collection.updateOne({ _id: oid(a.id) }, { $set: { ...a.set, orderDate: day, orderNo: n } });
    }
    await Counter.collection.deleteMany({ restaurantId, key: /^order:/ });
    for (const [day, n] of perDay) await Counter.collection.insertOne({ restaurantId, key: `order:${day}`, seq: n });

    const paidOrders = parties.reduce((s, p) => s + (p.paymentId ? p.orders.length : 0), 0);
    return { created: true, orders: all.length, paidOrders, live: live.length, refunds: parties.filter((p) => p.refundId).length, today: todayDhaka };
  } catch (e) {
    await removeSample(base.restaurant._id).catch(() => {});
    throw e;
  } finally {
    await new Promise((r) => server.close(r));
  }
}

/**
 * Give the existing sample restaurant's dishes their photos (a live sample made before D106 has none). Only touches the `image` of
 * dishes that have none, matched by their English name; returns how many were set. Nothing else is changed.
 */
export async function addSamplePhotos() {
  const restaurant = await runUnscoped(() => Restaurant.findOne({ slug: SAMPLE.slug }));
  if (!restaurant) return null;
  let set = 0;
  await runWithTenant(restaurant._id, async () => {
    for (const item of await MenuItem.find({ $or: [{ image: { $exists: false } }, { 'image.url': { $exists: false } }] })) {
      const image = photoFor({ nameEn: item.nameEn });
      if (!image) continue;
      item.image = image;
      await item.save();
      set += 1;
    }
  });
  return set;
}
