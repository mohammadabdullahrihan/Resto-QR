import express from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { authenticate } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { startDb, stopDb, clearDb, makeRestaurant, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD } from './helpers.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { User } from '../src/models/User.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
// A stand-in for any ordinary staff route, to observe what authenticate() lets through.
const staffApp = express();
staffApp.get('/staff', authenticate, (req, res) => res.json({ ok: true, user: req.user }));
staffApp.use(errorHandler);

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const body = (over = {}) => ({
  name: 'নতুন রেস্টুরেন্ট',
  slug: 'new-place',
  vatPercent: 5,
  serviceChargePercent: 10,
  owner: { name: 'Owner One', email: 'Owner1@New-Place.test' },
  ...over,
});

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

async function asSuper() {
  await makeSuperadmin();
  return (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
}

describe('POST /super/restaurants', () => {
  test('creates the restaurant and its owner with a one-time temporary password', async () => {
    const token = await asSuper();
    const res = await request(app).post('/api/v1/super/restaurants').set(auth(token)).send(body());
    expect(res.status).toBe(201);
    expect(res.body.restaurant).toMatchObject({ slug: 'new-place', vatPercent: 5, serviceChargePercent: 10, plan: 'free', subscriptionStatus: 'active', timezone: 'Asia/Dhaka' });
    expect(res.body.owner).toMatchObject({ role: 'owner', email: 'owner1@new-place.test', mustChangePassword: true, restaurantId: res.body.restaurant.id });
    expect(res.body.temporaryPassword).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(JSON.stringify(res.body)).not.toMatch(/Hash|\$2[aby]\$/);

    // the owner can sign in with it immediately, and is flagged to change it
    const login = await loginAs(request, app, 'owner1@new-place.test', res.body.temporaryPassword);
    expect(login.status).toBe(200);
    expect(login.body.user.mustChangePassword).toBe(true);
  });

  test('writes a platform-level audit row (no restaurantId)', async () => {
    const token = await asSuper();
    const res = await request(app).post('/api/v1/super/restaurants').set(auth(token)).send(body());
    const rows = await runUnscoped(() => AuditLog.find({ action: 'restaurant.create' }));
    expect(rows).toHaveLength(1);
    expect(rows[0].restaurantId).toBeNull();
    expect(String(rows[0].entityId)).toBe(res.body.restaurant.id);
  });

  test('is atomic: nothing is created when the owner email is taken', async () => {
    const token = await asSuper();
    await makeRestaurant('existing'); // owner@existing.test
    const res = await request(app).post('/api/v1/super/restaurants').set(auth(token)).send(body({ owner: { name: 'X', email: 'owner@existing.test' } }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE');
    expect(await runUnscoped(() => Restaurant.exists({ slug: 'new-place' }))).toBeNull();
  });

  test('duplicate slug → 409', async () => {
    const token = await asSuper();
    await makeRestaurant('new-place');
    const res = await request(app).post('/api/v1/super/restaurants').set(auth(token)).send(body());
    expect(res.status).toBe(409);
  });

  test.each([
    ['slug with spaces', { slug: 'bad slug' }],
    ['slug too short', { slug: 'ab' }],
    ['percent with 3 decimals', { vatPercent: 5.123 }],
    ['percent over 100', { serviceChargePercent: 101 }],
    ['unknown plan', { plan: 'platinum' }],
    ['no owner email', { owner: { name: 'X' } }],
    ['bad owner email', { owner: { name: 'X', email: 'nope' } }],
    ['empty name', { name: '' }],
  ])('validation: %s → 400', async (_n, over) => {
    const token = await asSuper();
    const res = await request(app).post('/api/v1/super/restaurants').set(auth(token)).send(body(over));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('only the superadmin may call it', async () => {
    const a = await makeRestaurant('alpha');
    const owner = await loginAs(request, app, 'owner@alpha.test', 'correct-horse-battery');
    expect((await request(app).post('/api/v1/super/restaurants').set(auth(owner.token)).send(body())).status).toBe(403);
    expect((await request(app).post('/api/v1/super/restaurants').send(body())).status).toBe(401);
    expect(a.restaurant).toBeTruthy();
  });
});

describe('GET /super/restaurants', () => {
  test('lists newest first with cursor pagination, and shows one restaurant with counts', async () => {
    const token = await asSuper();
    for (const s of ['aaa', 'bbb', 'ccc']) await makeRestaurant(s);
    const p1 = await request(app).get('/api/v1/super/restaurants?limit=2').set(auth(token));
    expect(p1.body.items.map((r) => r.slug)).toEqual(['ccc', 'bbb']);
    expect(p1.body.nextCursor).toBeTruthy();
    const p2 = await request(app).get(`/api/v1/super/restaurants?limit=2&cursor=${p1.body.nextCursor}`).set(auth(token));
    expect(p2.body.items.map((r) => r.slug)).toEqual(['aaa']);
    expect(p2.body.nextCursor).toBeNull();

    const id = p1.body.items[0].id;
    const one = await request(app).get(`/api/v1/super/restaurants/${id}`).set(auth(token));
    expect(one.status).toBe(200);
    expect(one.body.counts).toEqual({ users: 2, tables: 0 });
  });

  test('bad or unknown ids → 404, bad query → 400', async () => {
    const token = await asSuper();
    expect((await request(app).get('/api/v1/super/restaurants/not-an-id').set(auth(token))).status).toBe(404);
    expect((await request(app).get('/api/v1/super/restaurants/64b7f0c2a1b2c3d4e5f60718').set(auth(token))).status).toBe(404);
    expect((await request(app).get('/api/v1/super/restaurants?limit=0').set(auth(token))).status).toBe(400);
  });
});

describe('suspend / unsuspend', () => {
  test('suspending ends the restaurant staff sessions immediately; unsuspending restores access', async () => {
    const token = await asSuper();
    const a = await makeRestaurant('alpha');
    const owner = await loginAs(request, app, 'owner@alpha.test', 'correct-horse-battery');
    expect((await request(staffApp).get('/staff').set(auth(owner.token))).status).toBe(200);

    const sus = await request(app).patch(`/api/v1/super/restaurants/${a.restaurant._id}/suspend`).set(auth(token));
    expect(sus.status).toBe(200);
    expect(sus.body.restaurant.subscriptionStatus).toBe('suspended');

    // existing access token: blocked at once (not after 15 minutes)
    const blocked = await request(staffApp).get('/staff').set(auth(owner.token));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_SUSPENDED');
    // refresh and login: blocked too
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', owner.cookie)).status).toBe(401);
    const login = await loginAs(request, app, 'owner@alpha.test', 'correct-horse-battery');
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe('ACCOUNT_SUSPENDED');

    await request(app).patch(`/api/v1/super/restaurants/${a.restaurant._id}/unsuspend`).set(auth(token));
    expect((await loginAs(request, app, 'owner@alpha.test', 'correct-horse-battery')).status).toBe(200);

    const rows = await runUnscoped(() => AuditLog.find({ action: { $in: ['restaurant.suspend', 'restaurant.unsuspend'] } }).sort({ createdAt: 1 }));
    expect(rows.map((r) => r.action)).toEqual(['restaurant.suspend', 'restaurant.unsuspend']);
  });

  test('suspending twice is idempotent (one audit row)', async () => {
    const token = await asSuper();
    const a = await makeRestaurant('alpha');
    for (let i = 0; i < 2; i++) await request(app).patch(`/api/v1/super/restaurants/${a.restaurant._id}/suspend`).set(auth(token));
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'restaurant.suspend' }))).toBe(1);
  });
});

describe('account guard on every request', () => {
  test('a user deactivated after login is locked out immediately', async () => {
    const a = await makeRestaurant('alpha');
    const owner = await loginAs(request, app, 'owner@alpha.test', 'correct-horse-battery');
    expect((await request(staffApp).get('/staff').set(auth(owner.token))).status).toBe(200);
    await runUnscoped(() => User.updateOne({ _id: a.owner._id }, { isActive: false }));
    const res = await request(staffApp).get('/staff').set(auth(owner.token));
    expect(res.status).toBe(401);
  });

  test('a token for a deleted restaurant is refused', async () => {
    const a = await makeRestaurant('alpha');
    const owner = await loginAs(request, app, 'owner@alpha.test', 'correct-horse-battery');
    await runUnscoped(() => Restaurant.deleteOne({ _id: a.restaurant._id }));
    const res = await request(staffApp).get('/staff').set(auth(owner.token));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('NO_TENANT');
  });
});
