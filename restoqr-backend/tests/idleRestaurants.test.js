import request from 'supertest';
import { createApp } from '../src/app.js';
import mongoose from '../src/config/mongoose.js';
import { startDb, stopDb, clearDb, makeWorld, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD, bearer } from './helpers.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

// D86: the platform owner's clean-up list: free restaurants, never paid, stand-alone, with no activity for N days (newest order, newest sign-in, creation day).
const app = createApp();
const DAY = 86_400_000;
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const ago = (days) => new Date(Date.now() - days * DAY);
const idle = (token, query = '') => request(app).get(`/api/v1/super/restaurants/idle${query}`).set(bearer(token));
const backdate = (w, days) => runUnscoped(() => Restaurant.collection.updateOne({ _id: w.restaurant._id }, { $set: { createdAt: ago(days) } }));
const stampLogin = (w, days) => mongoose.connection.collection('users').updateMany({ restaurantId: oid(w.restaurant._id) }, { $set: { lastLoginAt: ago(days) } });
const clearLogins = (w) => mongoose.connection.collection('users').updateMany({ restaurantId: oid(w.restaurant._id) }, { $unset: { lastLoginAt: '' } });
const order = (w, n, placedAt) => ({ restaurantId: oid(w.restaurant._id), orderDate: '2026-01-01', orderNo: n, source: 'qr', status: 'paid', placedAt });

let token;
let OLD; // free, created 100 days ago, no orders, no sign-in: idle
let ORDERED; // old, but an order 10 days ago: active
let LOGGED; // old, but a sign-in 5 days ago: active
let NEW; // created 3 days ago: too young to be idle
let PAID; // has a paid period: never listed
let CONFIRMED; // a confirmed fee payment in its history: never listed
let GROUPED; // part of an outlet group: never listed

beforeAll(async () => {
  await startDb();
  await clearDb();
  OLD = await makeWorld(request, app, 'old-one');
  ORDERED = await makeWorld(request, app, 'ordered-one');
  LOGGED = await makeWorld(request, app, 'logged-one');
  NEW = await makeWorld(request, app, 'new-one');
  PAID = await makeWorld(request, app, 'paid-one');
  CONFIRMED = await makeWorld(request, app, 'confirmed-one');
  GROUPED = await makeWorld(request, app, 'group-one');
  await makeSuperadmin();
  token = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
  for (const w of [OLD, ORDERED, LOGGED, PAID, CONFIRMED, GROUPED]) {
    await backdate(w, 100);
    await clearLogins(w);
  }
  await backdate(NEW, 3);
  await clearLogins(NEW);
  await stampLogin(LOGGED, 5);
  await mongoose.connection.collection('orders').insertMany([order(ORDERED, 1, ago(10)), order(OLD, 1, ago(90)), order(OLD, 2, ago(80))]);
  await runUnscoped(() => Restaurant.updateOne({ _id: PAID.restaurant._id }, { paidUntil: new Date(Date.now() + 20 * DAY), plan: 'qr_basic' }));
  await runUnscoped(() => Restaurant.updateOne({ _id: GROUPED.restaurant._id }, { groupId: GROUPED.restaurant._id }));
  await mongoose.connection.collection('subscriptionpayments').insertOne({
    restaurantId: oid(CONFIRMED.restaurant._id), status: 'confirmed', method: 'bkash', trxId: 'IDLE00001', expectedPaisa: 99900, createdAt: ago(60),
  });
}, 120_000);
afterAll(stopDb);

describe('GET /super/restaurants/idle (D86)', () => {
  test('lists only the free, never-paid, stand-alone restaurants with no recent activity', async () => {
    const res = await idle(token);
    expect(res.status).toBe(200);
    expect(res.body.days).toBe(60);
    expect(res.body.items.map((r) => r.slug)).toEqual(['old-one']);
  });

  test('the row says how long, since when and how many orders ever', async () => {
    const [row] = (await idle(token)).body.items;
    expect(row).toMatchObject({ slug: 'old-one', orders: 2, lastLoginAt: null });
    expect(row.idleDays).toBeGreaterThanOrEqual(79); // its newest order was 80 days ago
    expect(row.idleDays).toBeLessThanOrEqual(81);
    expect(new Date(row.lastOrderAt).getTime()).toBeLessThan(Date.now() - 79 * DAY);
  });

  test('a longer window shrinks the list, a shorter one grows it', async () => {
    expect((await idle(token, '?days=90')).body.items.map((r) => r.slug)).toEqual([]);
    const short = (await idle(token, '?days=14')).body.items.map((r) => r.slug);
    expect(short).toContain('old-one');
    expect(short).not.toContain('new-one');
  });

  test('longest idle first', async () => {
    await mongoose.connection.collection('orders').deleteMany({ restaurantId: oid(ORDERED.restaurant._id) });
    await clearLogins(LOGGED);
    const slugs = (await idle(token)).body.items.map((r) => r.slug);
    expect(slugs.slice(0, 2).sort()).toEqual(['logged-one', 'ordered-one']);
    expect(slugs).toContain('old-one');
    expect(slugs).not.toContain('paid-one');
    expect(slugs).not.toContain('confirmed-one');
    expect(slugs).not.toContain('group-one');
    expect(slugs).not.toContain('new-one');
  });

  test('the window is validated', async () => {
    expect((await idle(token, '?days=3')).status).toBe(400);
    expect((await idle(token, '?days=abc')).status).toBe(400);
  });

  test('exposes no secrets, owner data or order content', async () => {
    const text = JSON.stringify((await idle(token)).body.items);
    expect(text).not.toMatch(/passwordHash|pinHash|refresh|token|phone|email|settings|items/i);
    expect(Object.keys((await idle(token)).body.items[0]).sort()).toEqual(
      ['createdAt', 'id', 'idleDays', 'lastActivityAt', 'lastLoginAt', 'lastOrderAt', 'name', 'orders', 'slug'],
    );
  });

  test('requires a signed-in superadmin', async () => {
    expect((await request(app).get('/api/v1/super/restaurants/idle')).status).toBe(401);
    expect((await idle(OLD.owner.token)).status).toBe(403);
  });
});
