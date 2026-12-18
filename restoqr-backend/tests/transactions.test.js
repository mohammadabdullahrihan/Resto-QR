import mongoose from '../src/config/mongoose.js';
import { startDb, stopDb, clearDb } from './helpers.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

describe('transactions (replica set)', () => {
  test('commit persists, abort rolls back', async () => {
    const session = await mongoose.startSession();
    await session.withTransaction(() => runUnscoped(() => Restaurant.create([{ name: 'A', slug: 'a-rest' }], { session })));
    await session.endSession();
    expect(await runUnscoped(() => Restaurant.countDocuments())).toBe(1);

    const s2 = await mongoose.startSession();
    await expect(
      s2.withTransaction(async () => {
        await runUnscoped(() => Restaurant.create([{ name: 'B', slug: 'b-rest' }], { session: s2 }));
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await s2.endSession();
    expect(await runUnscoped(() => Restaurant.countDocuments())).toBe(1);
  });
});
