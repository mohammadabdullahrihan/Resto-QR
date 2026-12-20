import http from 'node:http';
import { jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { initSockets, getIo, roomsForRole } from '../src/sockets/index.js';
import { startDb, stopDb, clearDb, makeRestaurant, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD } from './helpers.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const PW = 'correct-horse-battery';
const patch = (t, body) => request(app).patch('/api/v1/restaurant').set(auth(t)).send(body);

beforeAll(async () => {
  await startDb();
  initSockets(http.createServer()); // no listener needed: we only observe what would be emitted
});
afterAll(async () => {
  getIo()?.close();
  await stopDb();
});
beforeEach(clearDb);

async function setup() {
  const a = await makeRestaurant('alpha');
  await makeRestaurant('beta');
  const owner = await loginAs(request, app, 'owner@alpha.test', PW);
  const waiter = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '4321' });
  return { a, owner, waiterToken: waiter.body.accessToken };
}

describe('GET /restaurant', () => {
  test('every staff role reads its own restaurant (staff view); anonymous → 401; superadmin → 403', async () => {
    const { owner, waiterToken } = await setup();
    const res = await request(app).get('/api/v1/restaurant').set(auth(owner.token));
    expect(res.status).toBe(200);
    expect(res.body.restaurant).toMatchObject({ slug: 'alpha', timezone: 'Asia/Dhaka', plan: 'free' });
    // The floor (waiter/kitchen/cashier) sees name and rates, not the plan, billing status or contact details.
    const floor = await request(app).get('/api/v1/restaurant').set(auth(waiterToken));
    expect(floor.status).toBe(200);
    expect(floor.body.restaurant).toMatchObject({ slug: 'alpha', vatPercent: expect.any(Number), serviceChargePercent: expect.any(Number), settings: { ordersEnabled: true, requireWaiterConfirm: true } });
    for (const k of ['plan', 'subscriptionStatus', 'phone', 'address', 'timezone']) expect(floor.body.restaurant).not.toHaveProperty(k);
    expect((await request(app).get('/api/v1/restaurant')).status).toBe(401);
    await makeSuperadmin();
    const sa = await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD);
    expect((await request(app).get('/api/v1/restaurant').set(auth(sa.token))).status).toBe(403);
  });
});

describe('PATCH /restaurant', () => {
  test('owner updates settings; only changed fields are audited with before/after', async () => {
    const { a, owner } = await setup();
    const res = await patch(owner.token, { name: 'নতুন নাম', vatPercent: 7.5, serviceChargePercent: 10, phone: '01700000000', requireWaiterConfirm: false, ordersEnabled: false });
    expect(res.status).toBe(200);
    expect(res.body.restaurant).toMatchObject({ name: 'নতুন নাম', vatPercent: 7.5, serviceChargePercent: 10, phone: '01700000000', ordersEnabled: false, settings: { requireWaiterConfirm: false, ordersEnabled: false } });

    const rows = await runUnscoped(() => AuditLog.find({ action: 'settings.update' }));
    expect(rows).toHaveLength(1);
    expect(String(rows[0].restaurantId)).toBe(String(a.restaurant._id));
    expect(Object.keys(rows[0].after).sort()).toEqual(['name', 'ordersEnabled', 'phone', 'requireWaiterConfirm', 'serviceChargePercent', 'vatPercent']);
    expect(rows[0].before.name).toBe('alpha');
    expect(rows[0].after.name).toBe('নতুন নাম');
  });

  test('a no-op update writes no audit row and emits nothing', async () => {
    const { owner } = await setup();
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    expect((await patch(owner.token, { vatPercent: 0 })).status).toBe(200);
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'settings.update' }))).toBe(0);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  test('broadcasts settings:updated to this restaurant\'s "all" room only', async () => {
    const { a, owner } = await setup();
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    await patch(owner.token, { ordersEnabled: false });
    expect(spy).toHaveBeenCalledTimes(1);
    const [packet, opts] = spy.mock.calls[0];
    expect(packet.data[0]).toBe('settings:updated');
    expect(packet.data[1]).toMatchObject({ slug: 'alpha', ordersEnabled: false });
    expect([...opts.rooms]).toEqual([`r:${a.restaurant._id}:all`]);
    spy.mockRestore();
  });

  test('only the owner may change settings', async () => {
    const { waiterToken } = await setup();
    expect((await patch(waiterToken, { name: 'x' })).status).toBe(403);
    expect((await request(app).patch('/api/v1/restaurant').send({ name: 'x' })).status).toBe(401);
  });

  test('cannot touch another restaurant, slug, plan or billing fields (strict body)', async () => {
    const { owner } = await setup();
    for (const body of [{ slug: 'hacked' }, { plan: 'pro' }, { subscriptionStatus: 'suspended' }, { restaurantId: '64b7f0c2a1b2c3d4e5f60718' }, { timezone: 'UTC' }]) {
      expect((await patch(owner.token, body)).status).toBe(400);
    }
    const me = await request(app).get('/api/v1/restaurant').set(auth(owner.token));
    expect(me.body.restaurant).toMatchObject({ slug: 'alpha', plan: 'free', subscriptionStatus: 'active' });
  });

  test.each([
    ['empty body', {}],
    ['blank name', { name: '  ' }],
    ['VAT 101%', { vatPercent: 101 }],
    ['3-decimal percent', { serviceChargePercent: 2.555 }],
    ['negative percent', { vatPercent: -1 }],
    ['string percent', { vatPercent: '5' }],
    ['non-boolean flag', { ordersEnabled: 'no' }],
  ])('validation: %s → 400', async (_n, body) => {
    const { owner } = await setup();
    expect((await patch(owner.token, body)).status).toBe(400);
  });
});

describe('logo', () => {
  const logo = (id, over = {}) => ({ publicId: `restoqr/${id}/logo/abc`, url: 'https://res.cloudinary.com/demo/image/upload/v1/restoqr/x/logo/abc.png', width: 400, height: 300, ...over });

  test('accepts this restaurant\'s upload, shows it publicly, and can be removed', async () => {
    const { a, owner } = await setup();
    const set = await patch(owner.token, { logo: logo(a.restaurant._id) });
    expect(set.status).toBe(200);
    expect(set.body.restaurant.logo).toMatchObject({ width: 400, height: 300 });
    const clear = await patch(owner.token, { logo: null });
    expect(clear.body.restaurant.logo).toBeNull();
  });

  test('rejects another restaurant\'s upload path, a non-Cloudinary URL and extra keys', async () => {
    const { a, owner } = await setup();
    expect((await patch(owner.token, { logo: logo('64b7f0c2a1b2c3d4e5f60718') })).status).toBe(400);
    expect((await patch(owner.token, { logo: logo(a.restaurant._id, { url: 'https://evil.example/x.png' }) })).status).toBe(400);
    expect((await patch(owner.token, { logo: logo(a.restaurant._id, { url: 'http://res.cloudinary.com/x.png' }) })).status).toBe(400);
    expect((await patch(owner.token, { logo: { ...logo(a.restaurant._id), extra: 1 } })).status).toBe(400);
  });

  test('the path rule is the logo folder: this restaurant\'s menu folder, a prefix lookalike and a traversal are refused', async () => {
    const { a, owner } = await setup();
    const id = a.restaurant._id;
    for (const publicId of [`restoqr/${id}/menu/abc`, `restoqr/${id}/logo`, `restoqr/${id}/logos/abc`, `restoqr/${id}x/logo/abc`, `x/restoqr/${id}/logo/abc`]) {
      const res = await patch(owner.token, { logo: logo(id, { publicId }) });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect((await patch(owner.token, { logo: logo(id) })).status).toBe(200);
  });

  test('only the owner may set or remove the logo; replacing it is audited', async () => {
    const { a, owner, waiterToken } = await setup();
    expect((await patch(waiterToken, { logo: null })).status).toBe(403);
    expect((await patch(owner.token, { logo: logo(a.restaurant._id) })).status).toBe(200);
    expect((await patch(owner.token, { logo: null })).status).toBe(200);
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'settings.update' }))).toBeGreaterThanOrEqual(2);
  });
});

describe('sockets', () => {
  test('every staff role joins the restaurant-wide room; unknown roles join nothing', () => {
    for (const r of ['owner', 'manager', 'cashier', 'waiter', 'kitchen']) expect(roomsForRole(r)).toContain('all');
    expect(roomsForRole('kitchen')).toEqual(['kitchen', 'all']);
    expect(roomsForRole('superadmin')).toEqual([]);
  });
});
