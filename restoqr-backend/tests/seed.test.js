import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { seedSuperAdmin, seedDemoRestaurant, DEMO_MENU, DEMO_PASSWORD, DEMO_PINS, DEMO_APPROVAL_PINS, DEMO_TABLE_COUNT } from '../src/scripts/seedData.js';
import { Category } from '../src/models/Category.js';
import { MenuItem } from '../src/models/MenuItem.js';
import { Table } from '../src/models/Table.js';
import { User } from '../src/models/User.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const counts = async (rid) =>
  runWithTenant(rid, async () => ({ categories: await Category.countDocuments(), items: await MenuItem.countDocuments(), tables: await Table.countDocuments(), users: await User.countDocuments() }));

describe('seedDemoRestaurant', () => {
  test('creates the restaurant, staff, a Bangla menu in paisa, tables and approval PINs', async () => {
    const r = await seedDemoRestaurant();
    expect(r.slug).toBe('demo');
    const itemCount = DEMO_MENU.reduce((n, g) => n + g.items.length, 0);
    expect(await counts(r._id)).toEqual({ categories: DEMO_MENU.length, items: itemCount, tables: DEMO_TABLE_COUNT, users: 5 }); // owner, manager, cashier, waiter, kitchen
    await runWithTenant(r._id, async () => {
      const items = await MenuItem.find();
      expect(items.every((i) => Number.isInteger(i.price) && i.price >= 1)).toBe(true);
      expect(items.some((i) => i.variants.length > 0)).toBe(true);
      const owner = await User.findOne({ role: 'owner' }).select('+pinHash');
      const manager = await User.findOne({ role: 'manager' }).select('+pinHash');
      const cashier = await User.findOne({ role: 'cashier' }).select('+pinHash');
      expect(owner.pinHash && manager.pinHash).toBeTruthy();
      expect(cashier.pinHash).toBeUndefined();
    });
  });

  test('is idempotent: a second run changes nothing', async () => {
    const first = await seedDemoRestaurant();
    const before = await counts(first._id);
    const second = await seedDemoRestaurant();
    expect(String(second._id)).toBe(String(first._id));
    expect(await counts(first._id)).toEqual(before);
    expect(await runUnscoped(() => Restaurant.countDocuments({ slug: 'demo' }))).toBe(1);
  });

  test('fills in only what is missing and never overwrites what someone changed', async () => {
    const r = await seedDemoRestaurant();
    await runWithTenant(r._id, async () => {
      await MenuItem.updateOne({ nameBn: 'ভুনা খিচুড়ি' }, { price: 19900 });
      await Table.deleteOne({ label: '6' });
    });
    await seedDemoRestaurant();
    await runWithTenant(r._id, async () => {
      expect((await MenuItem.findOne({ nameBn: 'ভুনা খিচুড়ি' })).price).toBe(19900); // the edit survived
      expect(await Table.countDocuments()).toBe(DEMO_TABLE_COUNT); // the missing table came back
    });
  });

  test('does not replace an approval PIN that someone already set', async () => {
    const r = await seedDemoRestaurant();
    await runWithTenant(r._id, () => User.updateOne({ role: 'manager' }, { pinHash: 'custom-hash' }));
    await seedDemoRestaurant();
    expect((await runWithTenant(r._id, () => User.findOne({ role: 'manager' }).select('+pinHash'))).pinHash).toBe('custom-hash');
  });

  test('the seeded logins really work: owner by email, waiter/kitchen by PIN, the menu is public through a table QR', async () => {
    await seedDemoRestaurant();
    const login = (b) => request(app).post('/api/v1/auth/login').send(b);
    expect((await login({ email: 'owner@demo.test', password: DEMO_PASSWORD })).status).toBe(200);
    for (const [role, pin] of Object.entries(DEMO_PINS)) {
      const res = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'demo', pin });
      expect([role, res.status, res.body.user?.role]).toEqual([role, 200, role]);
    }
    const owner = (await login({ email: 'owner@demo.test', password: DEMO_PASSWORD })).body.accessToken;
    const table = (await request(app).get('/api/v1/tables').set(bearer(owner))).body.items.find((t) => t.label === '1');
    const entry = await request(app).get(`/api/v1/public/r/demo/t/${table.qrToken}`);
    expect(entry.status).toBe(200);
    expect(entry.body.menu.categories).toHaveLength(DEMO_MENU.length);
    expect(entry.body.menu.categories[0].items.length).toBeGreaterThan(0);
  });

  test('the approval PINs are accepted for refunds but cannot sign in', async () => {
    await seedDemoRestaurant();
    for (const [role, pin] of Object.entries(DEMO_APPROVAL_PINS)) {
      const res = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'demo', pin });
      expect([role, res.status]).toEqual([role, 401]);
    }
  });
});

describe('seedSuperAdmin', () => {
  test('creates the platform admin once, and skips when not configured', async () => {
    expect(await seedSuperAdmin({})).toBe(false);
    expect(await seedSuperAdmin({ email: 'root@example.test', password: 'a-long-password-1' })).toBe(true);
    expect(await seedSuperAdmin({ email: 'root@example.test', password: 'a-long-password-1' })).toBe(true);
    expect(await runUnscoped(() => User.countDocuments({ role: 'superadmin' }))).toBe(1);
  });
});
