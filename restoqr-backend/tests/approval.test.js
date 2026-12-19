import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { verifyApproverPin, MAX_PIN_STRIKES } from '../src/utils/approval.js';
import { hashSecret } from '../src/modules/auth/auth.service.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

async function world() {
  const a = await makeRestaurant('alpha');
  const b = await makeRestaurant('beta');
  const mk = (restaurantId, role, over = {}) =>
    runUnscoped(async () =>
      User.create({ restaurantId, name: role, role, email: `${role}${Math.random()}@x.test`, passwordHash: 'x', pinHash: await hashSecret('2468'), ...over }),
    );
  const manager = await mk(a.restaurant._id, 'manager');
  return { a, b, manager, mk };
}
const verify = (rid, id, pin) => runWithTenant(rid, () => verifyApproverPin(id, pin));
const reload = (id) => runUnscoped(() => User.findById(id));
const fails = async (p) => p.then(() => null, (e) => e);

test('returns the approver for the right PIN', async () => {
  const { a, manager } = await world();
  const got = await verify(a.restaurant._id, manager._id, '2468');
  expect(String(got._id)).toBe(String(manager._id));
});

test('an owner can approve too', async () => {
  const { a, mk } = await world();
  const owner = await mk(a.restaurant._id, 'owner');
  expect(await verify(a.restaurant._id, owner._id, '2468')).toBeTruthy();
});

test('wrong PIN → 401 and counts a strike; the 3rd strike locks for 5 minutes (even the right PIN is then refused)', async () => {
  const { a, manager } = await world();
  for (let i = 1; i < MAX_PIN_STRIKES; i++) {
    const e = await fails(verify(a.restaurant._id, manager._id, '0000'));
    expect(e).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect((await reload(manager._id)).approvalFailedAttempts).toBe(i);
  }
  const third = await fails(verify(a.restaurant._id, manager._id, '0000'));
  expect(third).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });

  const locked = await fails(verify(a.restaurant._id, manager._id, '2468'));
  expect(locked).toMatchObject({ status: 429, code: 'PIN_LOCKED' });
  const row = await reload(manager._id);
  expect(row.approvalLockedUntil.getTime()).toBeGreaterThan(Date.now() + 4 * 60 * 1000);
  expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'auth.pin_locked', entityId: manager._id }))).toBe(1);
});

test('the lock expires; a correct PIN afterwards works and clears the state', async () => {
  const { a, manager } = await world();
  await runUnscoped(() => User.updateOne({ _id: manager._id }, { approvalLockedUntil: new Date(Date.now() - 1000), approvalFailedAttempts: 2 }));
  expect(await verify(a.restaurant._id, manager._id, '2468')).toBeTruthy();
  const row = await reload(manager._id);
  expect(row.approvalFailedAttempts).toBe(0);
  expect(row.approvalLockedUntil).toBeNull();
});

test('a correct PIN resets earlier strikes', async () => {
  const { a, manager } = await world();
  await fails(verify(a.restaurant._id, manager._id, '1111'));
  await fails(verify(a.restaurant._id, manager._id, '1111'));
  await verify(a.restaurant._id, manager._id, '2468');
  await fails(verify(a.restaurant._id, manager._id, '1111'));
  expect((await reload(manager._id)).approvalFailedAttempts).toBe(1);
});

test('the lock is per approver: another manager is unaffected', async () => {
  const { a, manager, mk } = await world();
  const other = await mk(a.restaurant._id, 'manager');
  for (let i = 0; i < MAX_PIN_STRIKES; i++) await fails(verify(a.restaurant._id, manager._id, '0000'));
  expect(await verify(a.restaurant._id, other._id, '2468')).toBeTruthy();
});

test.each([
  ['inactive approver', (a, mk) => mk(a.restaurant._id, 'manager', { isActive: false })],
  ['cashier (not an approver role)', (a, mk) => mk(a.restaurant._id, 'cashier')],
  ['waiter (login PIN is not an approval PIN)', (a, mk) => mk(a.restaurant._id, 'waiter')],
  ['approver of another restaurant', (a, mk, b) => mk(b.restaurant._id, 'manager')],
])('rejects %s with 404, even with the right PIN', async (_n, make) => {
  const { a, b, mk } = await world();
  const who = await make(a, mk, b);
  expect(await fails(verify(a.restaurant._id, who._id, '2468'))).toMatchObject({ status: 404 });
});

test('an unknown approver id is 404', async () => {
  const { a } = await world();
  expect(await fails(verify(a.restaurant._id, '64b7f0c2a1b2c3d4e5f60718', '2468'))).toMatchObject({ status: 404 });
});

test('an approver with no PIN set can never be verified, and strikes still count', async () => {
  const { a, mk } = await world();
  const noPin = await mk(a.restaurant._id, 'manager', { pinHash: undefined });
  expect(await fails(verify(a.restaurant._id, noPin._id, '2468'))).toMatchObject({ status: 401 });
  expect((await reload(noPin._id)).approvalFailedAttempts).toBe(1);
});

test('concurrent wrong guesses cannot exceed the strike limit unnoticed', async () => {
  const { a, manager } = await world();
  await Promise.all(Array.from({ length: 6 }, () => fails(verify(a.restaurant._id, manager._id, '0000'))));
  const row = await reload(manager._id);
  expect(row.approvalLockedUntil).not.toBeNull();
  expect(await fails(verify(a.restaurant._id, manager._id, '2468'))).toMatchObject({ status: 429 });
});

test('a burst of parallel guesses is capped at the strike limit, and the approver is then locked even for the right PIN', async () => {
  const { a, manager } = await world();
  const results = await Promise.all(Array.from({ length: 40 }, () => fails(verify(a.restaurant._id, manager._id, '0000'))));
  const compared = results.filter((e) => e?.status === 401).length;
  expect(compared).toBeLessThanOrEqual(MAX_PIN_STRIKES); // the other 37+ were refused WITHOUT a PIN comparison
  expect(results.filter((e) => e?.status === 429).length).toBeGreaterThanOrEqual(40 - MAX_PIN_STRIKES);
  expect(await fails(verify(a.restaurant._id, manager._id, '2468'))).toMatchObject({ status: 429, code: 'PIN_LOCKED' });
  expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'auth.pin_locked', entityId: manager._id }))).toBe(1);
});
