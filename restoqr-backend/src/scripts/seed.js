// Dev/bootstrap seed. Idempotent. Usage: npm run seed
// Creates the super admin from SEED_SUPERADMIN_* and a demo restaurant with one user per role.
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { User } from '../models/User.js';
import { Restaurant } from '../models/Restaurant.js';
import { hashSecret } from '../modules/auth/auth.service.js';
import { runUnscoped, runWithTenant } from '../utils/tenantContext.js';

const DEMO_PASSWORD = 'demo-password-123';
const DEMO_PINS = { waiter: '1111', kitchen: '2222' };

async function upsertUser(filter, doc) {
  const existing = await User.findOne(filter);
  if (existing) return existing;
  return User.create(doc);
}

await connectDb();

await runUnscoped(async () => {
  if (env.SEED_SUPERADMIN_EMAIL && env.SEED_SUPERADMIN_PASSWORD) {
    await upsertUser(
      { email: env.SEED_SUPERADMIN_EMAIL },
      {
        name: 'Super Admin',
        email: env.SEED_SUPERADMIN_EMAIL,
        passwordHash: await hashSecret(env.SEED_SUPERADMIN_PASSWORD),
        role: 'superadmin',
      },
    );
    console.log(`Super admin ready: ${env.SEED_SUPERADMIN_EMAIL}`);
  } else {
    console.log('SEED_SUPERADMIN_EMAIL / SEED_SUPERADMIN_PASSWORD not set: skipping super admin');
  }

  if (env.NODE_ENV === 'production') return;

  const restaurant =
    (await Restaurant.findOne({ slug: 'demo' })) ??
    (await Restaurant.create({ name: 'ডেমো রেস্টুরেন্ট', slug: 'demo', vatPercent: 5, serviceChargePercent: 5 }));

  await runWithTenant(restaurant._id, async () => {
    for (const role of ['owner', 'manager', 'cashier']) {
      await upsertUser(
        { email: `${role}@demo.test` },
        { name: `Demo ${role}`, email: `${role}@demo.test`, passwordHash: await hashSecret(DEMO_PASSWORD), role },
      );
    }
    for (const [role, pin] of Object.entries(DEMO_PINS)) {
      await upsertUser(
        { role, name: `Demo ${role}` },
        { name: `Demo ${role}`, role, pinHash: await hashSecret(pin) },
      );
    }
  });
  console.log(`Demo restaurant "demo" ready. Emails: owner|manager|cashier@demo.test / ${DEMO_PASSWORD}`);
  console.log(`PIN logins (slug "demo"): waiter ${DEMO_PINS.waiter}, kitchen ${DEMO_PINS.kitchen}`);
});

await disconnectDb();
