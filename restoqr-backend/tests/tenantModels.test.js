import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { Table, newQrToken } from '../src/models/Table.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { ApprovalAttempt } from '../src/models/ApprovalAttempt.js';
import mongoose from '../src/config/mongoose.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

// One cross-tenant test per tenant-scoped collection (Gate 1). Add a block here for every new one.
async function two() {
  const a = await makeRestaurant('alpha');
  const b = await makeRestaurant('beta');
  return { a: a.restaurant._id, b: b.restaurant._id };
}
const as = (rid, fn) => runWithTenant(rid, fn);

describe('Table', () => {
  test('is invisible and immutable across tenants; the same label is allowed in both', async () => {
    const { a, b } = await two();
    const ta = await as(a, () => Table.create({ label: 'T1', qrToken: newQrToken() }));
    await as(b, () => Table.create({ label: 'T1', qrToken: newQrToken() }));

    expect(await as(b, () => Table.findById(ta._id))).toBeNull();
    expect(await as(b, () => Table.countDocuments())).toBe(1);
    expect((await as(b, () => Table.updateOne({ _id: ta._id }, { label: 'hijack' }))).matchedCount).toBe(0);
    expect((await as(b, () => Table.deleteOne({ _id: ta._id }))).deletedCount).toBe(0);
    expect((await as(a, () => Table.findById(ta._id))).label).toBe('T1');
  });

  test('a label is unique within one restaurant, and QR tokens are long, random and unique', async () => {
    const { a } = await two();
    await as(a, () => Table.create({ label: 'T1', qrToken: newQrToken() }));
    await expect(as(a, () => Table.create({ label: 'T1', qrToken: newQrToken() }))).rejects.toThrow(/duplicate key|E11000/);
    const tokens = new Set(Array.from({ length: 200 }, newQrToken));
    expect(tokens.size).toBe(200);
    expect([...tokens][0]).toMatch(/^[A-Za-z0-9_-]{22}$/); // 16 random bytes, base64url
  });

  test('cannot be created for another tenant by passing restaurantId', async () => {
    const { a, b } = await two();
    await expect(as(a, () => Table.create({ label: 'X', qrToken: newQrToken(), restaurantId: b }))).rejects.toThrow();
  });
});

describe('User', () => {
  test('staff of another restaurant are not visible or writable', async () => {
    const { a, b } = await two();
    const aUsers = await as(a, () => User.find());
    const bUsers = await as(b, () => User.find());
    const ids = new Set(aUsers.map((u) => String(u._id)));
    expect(bUsers.every((u) => !ids.has(String(u._id)))).toBe(true);
    expect((await as(b, () => User.updateMany({ _id: { $in: [...ids] } }, { isActive: false }))).matchedCount).toBe(0);
  });
});

describe('AuditLog', () => {
  test('a restaurant only reads its own audit rows', async () => {
    const { a, b } = await two();
    await as(a, () => AuditLog.create({ restaurantId: a, action: 'settings.update', entity: 'restaurant' }));
    await as(b, () => AuditLog.create({ restaurantId: b, action: 'settings.update', entity: 'restaurant' }));
    expect(await as(a, () => AuditLog.countDocuments())).toBe(1);
    expect(await as(b, () => AuditLog.countDocuments())).toBe(1);
    expect(await runUnscoped(() => AuditLog.countDocuments())).toBe(2);
    await expect(as(a, () => AuditLog.create({ restaurantId: b, action: 'settings.update' }))).rejects.toThrow();
  });
});

describe('ApprovalAttempt', () => {
  test('wrong-PIN strikes of one restaurant are invisible and immutable from another, and cannot be created across tenants', async () => {
    const { a, b } = await two();
    const [approverId, requesterId] = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
    const row = await as(a, () => ApprovalAttempt.create({ approverId, requesterId, failedAttempts: 2 }));
    expect(await as(b, () => ApprovalAttempt.findById(row._id))).toBeNull();
    expect(await as(b, () => ApprovalAttempt.countDocuments())).toBe(0);
    expect((await as(b, () => ApprovalAttempt.updateOne({ _id: row._id }, { failedAttempts: 0 }))).matchedCount).toBe(0);
    expect((await as(b, () => ApprovalAttempt.deleteMany({ approverId }))).deletedCount).toBe(0);
    expect((await as(a, () => ApprovalAttempt.findById(row._id))).failedAttempts).toBe(2);
    await expect(as(a, () => ApprovalAttempt.create({ restaurantId: b, approverId, requesterId }))).rejects.toThrow();
  });
});
