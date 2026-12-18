import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from '../src/config/mongoose.js';
import { User } from '../src/models/User.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { hashSecret } from '../src/modules/auth/auth.service.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

let mongod;

export async function startDb() {
  // Single-node replica set: required for multi-document transactions (docs/04_TRD.md §1.4).
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

export async function stopDb() {
  await mongoose.disconnect();
  await mongod?.stop();
}

export const clearDb = () =>
  runUnscoped(() => Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({}, { unscoped: true }).catch(() => {}))));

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
