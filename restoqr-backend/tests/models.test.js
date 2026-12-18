import { startDb, stopDb, clearDb } from './helpers.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { User } from '../src/models/User.js';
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
  test('defaults: no strikes, no lock, no forced password change', async () => {
    const u = await runUnscoped(() => User.create({ name: 'Root', role: 'superadmin' }));
    expect(u).toMatchObject({ approvalFailedAttempts: 0, approvalLockedUntil: null, mustChangePassword: false });
  });
});
