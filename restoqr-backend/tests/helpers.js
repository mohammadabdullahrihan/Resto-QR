import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from '../src/config/mongoose.js';
import { User } from '../src/models/User.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { hashSecret } from '../src/modules/auth/auth.service.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

let mongod;

export async function startDb() {
  // Single-node replica set: required for multi-document transactions (docs/04_TRD.md §1.4).
  // A generous launch timeout: with many suites starting a mongod at once (or a busy CI runner) the
  // 10 s default is not always enough, and that is a flake, not a bug.
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 90_000 }] });
  await mongoose.connect(mongod.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

export async function stopDb() {
  await mongoose.disconnect();
  await mongod?.stop();
}

export const clearDb = async () => {
  await runUnscoped(() => Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({}, { unscoped: true }).catch(() => {}))));
  // AuditLog is append-only at the model level, so wipe it through the raw driver (tests only).
  await mongoose.connection.collection('auditlogs').deleteMany({});
  await mongoose.connection.collection('orders').deleteMany({}); // orders are guarded against bulk edits, so wipe them raw
  await mongoose.connection.collection('payments').deleteMany({}); // payments can never be deleted through the model
  await mongoose.connection.collection('refunds').deleteMany({});
};

/** Creates a restaurant with an owner (email) and a waiter (PIN). */
export async function makeRestaurant(slug, { suspended = false } = {}) {
  return runUnscoped(async () => {
    const restaurant = await Restaurant.create({
      name: slug,
      slug,
      subscriptionStatus: suspended ? 'suspended' : 'active',
    });
    const owner = await User.create({
      restaurantId: restaurant._id,
      name: 'Owner',
      email: `owner@${slug}.test`,
      passwordHash: await hashSecret('correct-horse-battery'),
      role: 'owner',
    });
    const waiter = await User.create({
      restaurantId: restaurant._id,
      name: 'Waiter',
      role: 'waiter',
      pinHash: await hashSecret('4321'),
    });
    return { restaurant, owner, waiter };
  });
}

export const SUPER_EMAIL = 'root@platform.test';
export const SUPER_PASSWORD = 'super-secret-password-1';

export async function makeSuperadmin() {
  return runUnscoped(() =>
    hashSecret(SUPER_PASSWORD).then((passwordHash) => User.create({ name: 'Root', email: SUPER_EMAIL, passwordHash, role: 'superadmin' })),
  );
}

/** Log in through the real endpoint; returns { token, cookie, body }. */
export async function loginAs(request, app, email, password) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return {
    status: res.status,
    token: res.body.accessToken,
    cookie: res.headers['set-cookie']?.find((c) => c.startsWith('rq_refresh='))?.split(';')[0],
    body: res.body,
  };
}

export const OWNER_PASSWORD = 'correct-horse-battery';

/**
 * A ready-to-use restaurant for API tests: the restaurant, its owner (logged in) and one logged-in
 * user per other role. Email roles are created through the real API and have already changed
 * their temporary password; PIN roles sign in with their PIN.
 */
export async function makeWorld(request, app, slug = 'alpha') {
  const w = await makeRestaurant(slug);
  const owner = await loginAs(request, app, `owner@${slug}.test`, OWNER_PASSWORD);
  const auth = (t) => ({ Authorization: `Bearer ${t}` });
  const emailUser = async (role) => {
    const email = `${role}@${slug}.test`;
    const created = await request(app).post('/api/v1/users').set(auth(owner.token)).send({ name: role, role, email });
    const first = await loginAs(request, app, email, created.body.temporaryPassword);
    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set(auth(first.token))
      .send({ currentPassword: created.body.temporaryPassword, newPassword: 'a-fresh-password-1' });
    return { id: created.body.user.id, token: changed.body.accessToken };
  };
  const pinUser = async (role, pin) => {
    const created = await request(app).post('/api/v1/users').set(auth(owner.token)).send({ name: role, role, pin });
    const login = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: slug, pin });
    return { id: created.body.user.id, token: login.body.accessToken };
  };
  return {
    ...w,
    slug,
    owner: { ...owner, id: String(w.owner._id) },
    manager: await emailUser('manager'),
    cashier: await emailUser('cashier'),
    kitchen: await pinUser('kitchen', '2222'),
    waiter: { id: String(w.waiter._id), token: (await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: slug, pin: '4321' })).body.accessToken },
  };
}
export const bearer = (t) => ({ Authorization: `Bearer ${t}` });
