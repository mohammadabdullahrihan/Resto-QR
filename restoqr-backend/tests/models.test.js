import { startDb, stopDb, clearDb } from './helpers.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { User } from '../src/models/User.js';
import { ApprovalAttempt } from '../src/models/ApprovalAttempt.js';
import { Table } from '../src/models/Table.js';
import mongoose from '../src/config/mongoose.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

describe('Restaurant model', () => {
  test('slug must be 3–60 chars of a-z, 0-9 and hyphen', async () => {
    const make = (slug) => runUnscoped(() => Restaurant.create({ name: 'x', slug }));
    await expect(make('ab')).rejects.toThrow();
    await expect(make('a'.repeat(61))).rejects.toThrow();
    await expect(make('Has Space')).rejects.toThrow();
    await expect(make('under_score')).rejects.toThrow();
    await expect(make('good-slug-1')).resolves.toBeTruthy();
  });

  test('slug is immutable after creation', async () => {
    const r = await runUnscoped(() => Restaurant.create({ name: 'x', slug: 'original' }));
    await runUnscoped(() => Restaurant.updateOne({ _id: r._id }, { slug: 'changed', name: 'renamed' }));
    const after = await runUnscoped(() => Restaurant.findById(r._id));
    expect(after.slug).toBe('original');
    expect(after.name).toBe('renamed'); // other fields still update
  });

  test('timezone is fixed to Asia/Dhaka and cannot be changed', async () => {
    const r = await runUnscoped(() => Restaurant.create({ name: 'x', slug: 'tz-test' }));
    expect(r.timezone).toBe('Asia/Dhaka');
    await expect(runUnscoped(() => Restaurant.create({ name: 'y', slug: 'tz-bad', timezone: 'UTC' }))).rejects.toThrow();
    await runUnscoped(() => Restaurant.updateOne({ _id: r._id }, { timezone: 'Asia/Dhaka' }));
  });

  test('logo keeps Cloudinary dimensions', async () => {
    const r = await runUnscoped(() =>
      Restaurant.create({ name: 'x', slug: 'logo-test', logo: { publicId: 'p', url: 'https://u', width: 200, height: 100 } }),
    );
    expect(r.logo.toObject()).toMatchObject({ publicId: 'p', url: 'https://u', width: 200, height: 100 });
  });
});

describe('User model new fields', () => {
  test('defaults: no forced password change; the approval-PIN strikes no longer live on the user (they are per approver+requester pair)', async () => {
    const u = await runUnscoped(() => User.create({ name: 'Root', role: 'superadmin' }));
    expect(u).toMatchObject({ mustChangePassword: false });
    expect(User.schema.path('approvalFailedAttempts')).toBeUndefined();
    expect(User.schema.path('approvalLockedUntil')).toBeUndefined();
  });
});

describe('ApprovalAttempt model', () => {
  const oid = () => new mongoose.Types.ObjectId();

  test('defaults: no strikes, no lock; approver and requester are required', async () => {
    const restaurantId = oid();
    const row = await runUnscoped(() => ApprovalAttempt.create({ restaurantId, approverId: oid(), requesterId: oid() }));
    expect(row).toMatchObject({ failedAttempts: 0, lockedUntil: null, lastAttemptAt: null });
    await expect(runUnscoped(() => ApprovalAttempt.create({ restaurantId, requesterId: oid() }))).rejects.toThrow();
    await expect(runUnscoped(() => ApprovalAttempt.create({ restaurantId, approverId: oid() }))).rejects.toThrow();
  });

  test('one row per (restaurant, approver, requester): a second is refused, a different requester or approver is fine', async () => {
    await ApprovalAttempt.init();
    const restaurantId = oid();
    const [approverId, requesterId] = [oid(), oid()];
    await runUnscoped(() => ApprovalAttempt.create({ restaurantId, approverId, requesterId }));
    await expect(runUnscoped(() => ApprovalAttempt.create({ restaurantId, approverId, requesterId }))).rejects.toThrow(/duplicate key|E11000/);
    await runUnscoped(() => ApprovalAttempt.create({ restaurantId, approverId, requesterId: oid() }));
    await runUnscoped(() => ApprovalAttempt.create({ restaurantId, approverId: oid(), requesterId }));
  });
});

describe('Table.guestEpoch', () => {
  test('defaults to 0 (never closed) and is an integer ms timestamp once bumped', async () => {
    const t = await runUnscoped(() => Table.create({ restaurantId: new mongoose.Types.ObjectId(), label: '1' }));
    expect(t.guestEpoch).toBe(0);
    const now = Date.now();
    await runUnscoped(() => Table.updateOne({ _id: t._id }, { $set: { guestEpoch: now } }));
    expect((await runUnscoped(() => Table.findById(t._id))).guestEpoch).toBe(now);
  });
});
