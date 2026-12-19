import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import mongoose from '../src/config/mongoose.js';
import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { runWithTenant } from '../src/utils/tenantContext.js';

// Gate 2: EVERY collection that carries a restaurantId is proven isolated, discovered from the schemas
// themselves, so a model added later is covered automatically (or this suite fails and says why).
// Register every model before the test table is built (top-level await: test.each reads it at load time).
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/models');
for (const f of fs.readdirSync(dir).filter((n) => /^[A-Z].*\.js$/.test(n))) await import(pathToFileURL(path.join(dir, f)).href);

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const tenantModels = () => mongoose.modelNames().map((n) => mongoose.model(n)).filter((m) => m.schema.path('restaurantId'));
const as = (rid, fn) => runWithTenant(rid, fn);
// Append-only models (AuditLog) refuse the write outright; that is stricter than matching nothing.
const touched = async (fn, key) => {
  try {
    return (await fn())[key];
  } catch {
    return 0;
  }
};

test('the discovery finds every tenant collection we know about (guards against an empty matrix)', () => {
  const names = tenantModels().map((m) => m.modelName);
  for (const n of ['AuditLog', 'Call', 'Category', 'Counter', 'MenuItem', 'Order', 'Payment', 'Refund', 'Table', 'TableSession', 'User']) expect(names).toContain(n);
  expect(names).not.toContain('Restaurant'); // the tenant itself is not scoped by restaurantId
});

describe('every tenant collection, tenant B against tenant A’s document', () => {
  let a, b;
  beforeEach(async () => {
    a = (await makeRestaurant('alpha')).restaurant._id;
    b = (await makeRestaurant('beta')).restaurant._id;
  });

  // A raw insert skips validation on purpose: the point is what B can reach, not how A's row was built.
  const seedA = async (M) => {
    const _id = new mongoose.Types.ObjectId();
    await M.collection.insertOne({ _id, restaurantId: a, marker: 'A-ONLY' });
    return _id;
  };

  test.each(tenantModels().map((m) => [m.modelName, m]))('%s', async (_name, M) => {
    const id = await seedA(M);
    const mine = await M.collection.countDocuments({ _id: id, marker: 'A-ONLY' });
    expect(mine).toBe(1);

    expect(await as(b, () => M.findById(id))).toBeNull();
    expect(await as(b, () => M.findOne({ _id: id }))).toBeNull();
    expect((await as(b, () => M.find({ _id: id }))).length).toBe(0);
    expect(await as(b, () => M.countDocuments({ _id: id }))).toBe(0);
    expect(await as(b, () => M.exists({ _id: id }))).toBeNull();
    expect(await as(b, () => M.distinct('marker', { _id: id }))).toEqual([]);
    expect(await touched(() => as(b, () => M.updateOne({ _id: id }, { $set: { marker: 'B-WAS-HERE' } }, { strict: false })), 'matchedCount')).toBe(0);
    expect(await touched(() => as(b, () => M.updateMany({ _id: id }, { $set: { marker: 'B-WAS-HERE' } }, { strict: false })), 'matchedCount')).toBe(0);
    expect(await as(b, () => M.findOneAndUpdate({ _id: id }, { $set: { marker: 'B-WAS-HERE' } }, { strict: false })).catch(() => null)).toBeNull();
    expect(await as(b, () => M.findByIdAndDelete(id)).catch(() => null)).toBeNull();
    expect(await touched(() => as(b, () => M.deleteOne({ _id: id })), 'deletedCount')).toBe(0);
    expect(await touched(() => as(b, () => M.deleteMany({ _id: id })), 'deletedCount')).toBe(0);
    expect(await as(b, () => M.aggregate([{ $match: { _id: id } }]))).toEqual([]);
    // An unfiltered aggregate sees exactly B's own rows (B has some, e.g. its owner) and never A's.
    const ownRows = await M.collection.countDocuments({ restaurantId: b });
    const grouped = await as(b, () => M.aggregate([{ $group: { _id: null, n: { $sum: 1 } } }]));
    expect(grouped.reduce((n, g) => n + g.n, 0)).toBe(ownRows);

    // B can neither create a row inside A nor smuggle A's id in through a filter.
    await expect(as(b, () => M.create({ restaurantId: a }))).rejects.toThrow();
    // Asking for restaurantId=A inside B's context is overridden by the guard: B only ever gets B's own rows.
    const smuggled = await as(b, () => M.find({ restaurantId: a }).lean());
    expect(smuggled.every((d) => String(d.restaurantId) === String(b))).toBe(true);

    // After all of that, A's document is exactly as it was, and A can still see it.
    expect(await M.collection.countDocuments({ _id: id, marker: 'A-ONLY' })).toBe(1);
    expect(await as(a, () => M.countDocuments({ _id: id }))).toBe(1);
  });

  test.each(tenantModels().map((m) => [m.modelName, m]))('%s fails closed with no tenant context', async (_name, M) => {
    await expect(M.find()).rejects.toThrow();
    await expect(M.countDocuments()).rejects.toThrow();
    await expect(M.aggregate([{ $match: {} }])).rejects.toThrow();
  });
});
