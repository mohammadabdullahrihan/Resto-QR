import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

describe('tenant isolation plugin', () => {
  test('queries only see the current restaurant', async () => {
    const a = await makeRestaurant('alpha');
    const b = await makeRestaurant('beta');
    const seenByA = await runWithTenant(a.restaurant._id, () => User.find());
    expect(seenByA).toHaveLength(2);
    expect(seenByA.every((u) => String(u.restaurantId) === String(a.restaurant._id))).toBe(true);
    // Another restaurant's document id resolves to "not found", not to the other tenant's data.
    const leaked = await runWithTenant(a.restaurant._id, () => User.findById(b.owner._id));
    expect(leaked).toBeNull();
  });

  test('updates and deletes cannot touch another tenant', async () => {
    const a = await makeRestaurant('alpha');
    const b = await makeRestaurant('beta');
    const res = await runWithTenant(a.restaurant._id, () => User.updateOne({ _id: b.owner._id }, { name: 'hacked' }));
    expect(res.matchedCount).toBe(0);
    const del = await runWithTenant(a.restaurant._id, () => User.deleteMany({ _id: b.owner._id }));
    expect(del.deletedCount).toBe(0);
    expect((await runUnscoped(() => User.findById(b.owner._id))).name).toBe('Owner');
  });

  test('aggregate is scoped', async () => {
    const a = await makeRestaurant('alpha');
    await makeRestaurant('beta');
    const rows = await runWithTenant(a.restaurant._id, () => User.aggregate([{ $group: { _id: null, n: { $sum: 1 } } }]));
    expect(rows[0].n).toBe(2);
  });

  test('save stamps the tenant and rejects a mismatched restaurantId', async () => {
    const a = await makeRestaurant('alpha');
    const b = await makeRestaurant('beta');
    const u = await runWithTenant(a.restaurant._id, () => User.create({ name: 'X', role: 'waiter' }));
    expect(String(u.restaurantId)).toBe(String(a.restaurant._id));
    await expect(
      runWithTenant(a.restaurant._id, () => User.create({ name: 'Y', role: 'waiter', restaurantId: b.restaurant._id })),
    ).rejects.toThrow(/does not match/);
  });

  test('insertMany stamps the tenant and rejects a mismatched restaurantId', async () => {
    const a = await makeRestaurant('alpha');
    const b = await makeRestaurant('beta');
    const docs = await runWithTenant(a.restaurant._id, () =>
      User.insertMany([
        { name: 'P', role: 'waiter' },
        { name: 'Q', role: 'kitchen' },
      ]),
    );
    expect(docs.every((d) => String(d.restaurantId) === String(a.restaurant._id))).toBe(true);
    await expect(
      runWithTenant(a.restaurant._id, () => User.insertMany([{ name: 'R', role: 'waiter', restaurantId: b.restaurant._id }])),
    ).rejects.toThrow(/does not match/);
    // nothing leaked into tenant B
    expect(await runWithTenant(b.restaurant._id, () => User.countDocuments({ name: { $in: ['P', 'Q', 'R'] } }))).toBe(0);
  });

  test('fails closed with no tenant context', async () => {
    await expect(User.find()).rejects.toThrow(/Tenant context missing/);
  });
});

describe('audit log', () => {
  test('is append-only', async () => {
    const a = await makeRestaurant('alpha');
    const entry = await runWithTenant(a.restaurant._id, () => AuditLog.create({ restaurantId: a.restaurant._id, action: 'settings.update' }));
    await expect(runWithTenant(a.restaurant._id, () => AuditLog.updateOne({ _id: entry._id }, { action: 'x' }))).rejects.toThrow(/append-only/);
    await expect(runWithTenant(a.restaurant._id, () => AuditLog.deleteOne({ _id: entry._id }))).rejects.toThrow(/append-only/);
  });
});
