import request from 'supertest';
import { createApp } from '../src/app.js';
import mongoose from '../src/config/mongoose.js';
import { startDb, stopDb, clearDb, makeWorld, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD, OWNER_PASSWORD, bearer } from './helpers.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

// D82: the superadmin can delete a restaurant that never paid, with ALL its data, so abandoned free sign-ups do not sit in the database for
// ever. A paid or grouped restaurant is refused (its records are financial records: suspend instead). The restaurant's code must be typed.
const app = createApp();
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const del = (token, id, body) => request(app).delete(`/api/v1/super/restaurants/${id}`).set(bearer(token)).send(body);
const count = (name, restaurantId) => mongoose.connection.collection(name).countDocuments({ restaurantId: oid(restaurantId) });
const order = (restaurantId, n) => ({ restaurantId: oid(restaurantId), orderDate: '2026-12-01', orderNo: n, source: 'qr', status: 'paid', subtotal: 100, vat: 0, serviceCharge: 0, discount: 0, total: 100, items: [] });

let superToken;
let FREE; // never paid, stand-alone: deletable
let PAID; // has a paid period
let KEEP; // a bystander: must be untouched
let GROUPED; // part of an outlet group

beforeAll(async () => {
  await startDb();
  await clearDb();
  FREE = await makeWorld(request, app, 'free-one');
  PAID = await makeWorld(request, app, 'paid-one');
  KEEP = await makeWorld(request, app, 'keep-one');
  GROUPED = await makeWorld(request, app, 'group-one');
  await makeSuperadmin();
  superToken = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
  await runUnscoped(() => Restaurant.updateOne({ _id: PAID.restaurant._id }, { paidUntil: new Date(Date.now() + 86_400_000 * 20), plan: 'qr_basic' }));
  await runUnscoped(() => Restaurant.updateOne({ _id: GROUPED.restaurant._id }, { groupId: GROUPED.restaurant._id }));
  await mongoose.connection.collection('orders').insertMany([order(FREE.restaurant._id, 1), order(FREE.restaurant._id, 2), order(KEEP.restaurant._id, 1)]);
}, 120_000);
afterAll(stopDb);

describe('DELETE /super/restaurants/:id (D82)', () => {
  test('without the restaurant code typed correctly nothing is deleted', async () => {
    const res = await del(superToken, FREE.restaurant._id, { confirmSlug: 'wrong-code' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await runUnscoped(() => Restaurant.exists({ _id: FREE.restaurant._id }))).toBeTruthy();
    expect(await count('orders', FREE.restaurant._id)).toBe(2);
  });

  test('only a superadmin may delete: an owner is refused, even of their own restaurant', async () => {
    const own = await del(FREE.owner.token, FREE.restaurant._id, { confirmSlug: FREE.restaurant.slug });
    expect([401, 403]).toContain(own.status);
    expect(await runUnscoped(() => Restaurant.exists({ _id: FREE.restaurant._id }))).toBeTruthy();
  });

  test('a restaurant that has paid is refused with NOT_DELETABLE and keeps everything', async () => {
    const res = await del(superToken, PAID.restaurant._id, { confirmSlug: PAID.restaurant.slug });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_DELETABLE');
    expect(await runUnscoped(() => Restaurant.exists({ _id: PAID.restaurant._id }))).toBeTruthy();
    expect(await runUnscoped(() => User.countDocuments({ restaurantId: PAID.restaurant._id }))).toBeGreaterThan(0);
  });

  test('a restaurant in an outlet group is refused with NOT_DELETABLE', async () => {
    const res = await del(superToken, GROUPED.restaurant._id, { confirmSlug: GROUPED.restaurant.slug });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_DELETABLE');
  });

  test('an unknown restaurant is 404', async () => {
    const res = await del(superToken, '000000000000000000000001', { confirmSlug: 'x' });
    expect(res.status).toBe(404);
  });

  test('a never-paid restaurant is erased with its data; another restaurant is untouched; one platform audit row says what was removed', async () => {
    const id = FREE.restaurant._id;
    const staffBefore = await runUnscoped(() => User.countDocuments({ restaurantId: id }));
    expect(staffBefore).toBeGreaterThan(0);

    const res = await del(superToken, id, { confirmSlug: FREE.restaurant.slug });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ deleted: true });
    expect(res.body.counts.orders).toBe(2);

    expect(await runUnscoped(() => Restaurant.exists({ _id: id }))).toBeNull();
    expect(await runUnscoped(() => User.countDocuments({ restaurantId: id }))).toBe(0);
    expect(await count('orders', id)).toBe(0);
    expect(await count('auditlogs', id)).toBe(0);

    // the bystander keeps everything
    expect(await runUnscoped(() => Restaurant.exists({ _id: KEEP.restaurant._id }))).toBeTruthy();
    expect(await count('orders', KEEP.restaurant._id)).toBe(1);

    // the audit row is platform level (no restaurantId), names the restaurant and the counts, and carries no secrets
    const rows = await runUnscoped(() => AuditLog.find({ action: 'restaurant.delete' }).lean());
    expect(rows).toHaveLength(1);
    expect(rows[0].restaurantId ?? null).toBeNull();
    expect(rows[0].before).toMatchObject({ slug: FREE.restaurant.slug });
    expect(rows[0].after).toMatchObject({ deleted: true, orders: 2 });

    // the deleted restaurant's owner can no longer sign in
    const login = await request(app).post('/api/v1/auth/login').send({ email: `owner@${FREE.restaurant.slug}.test`, password: OWNER_PASSWORD });
    expect(login.status).toBe(401);
  });
});
