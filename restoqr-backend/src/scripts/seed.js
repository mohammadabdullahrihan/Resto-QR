// Dev/bootstrap seed. Idempotent. Usage: npm run seed
// Creates the super admin from SEED_SUPERADMIN_* and (outside production) the demo restaurant:
// staff, a Bangla menu, tables and refund-approval PINs. See seedData.js for what exactly.
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../config/db.js';
import { seedSuperAdmin, seedDemoRestaurant, DEMO_PASSWORD, DEMO_PINS, DEMO_APPROVAL_PINS, DEMO_TABLE_COUNT } from './seedData.js';

await connectDb();

if (await seedSuperAdmin({ email: env.SEED_SUPERADMIN_EMAIL, password: env.SEED_SUPERADMIN_PASSWORD })) {
  console.log(`Super admin ready: ${env.SEED_SUPERADMIN_EMAIL}`);
} else {
  console.log('SEED_SUPERADMIN_EMAIL / SEED_SUPERADMIN_PASSWORD not set: skipping super admin');
}

if (env.NODE_ENV !== 'production') {
  await seedDemoRestaurant();
  console.log(`Demo restaurant "demo" ready (menu + ${DEMO_TABLE_COUNT} tables). Emails: owner|manager|cashier@demo.test / ${DEMO_PASSWORD}`);
  console.log(`PIN logins (slug "demo"): waiter ${DEMO_PINS.waiter}, kitchen ${DEMO_PINS.kitchen}`);
  console.log(`Refund approval PINs (not for login): manager ${DEMO_APPROVAL_PINS.manager}, owner ${DEMO_APPROVAL_PINS.owner}`);
}

await disconnectDb();
