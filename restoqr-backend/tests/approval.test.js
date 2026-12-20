import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { ApprovalAttempt } from '../src/models/ApprovalAttempt.js';
import { verifyApproverPin, MAX_PIN_STRIKES, APPROVER_BRAKE_LIMIT, APPROVER_BRAKE_WINDOW_MS, DAILY_PIN_LIMIT } from '../src/utils/approval.js';
import { hashSecret } from '../src/modules/auth/auth.service.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

// Strikes and the lock are counted per (approver, requester) pair: the requester is the logged-in user at whose counter
// the PIN is typed (the cashier). Wrong PINs can only lock THAT requester out of THAT approver.
async function world() {
  const a = await makeRestaurant('alpha');
  const b = await makeRestaurant('beta');
  const mk = (restaurantId, role, over = {}) =>
    runUnscoped(async () =>
      User.create({ restaurantId, name: role, role, email: `${role}${Math.random()}@x.test`, passwordHash: 'x', pinHash: await hashSecret('2468'), ...over }),
    );
  const manager = await mk(a.restaurant._id, 'manager');
  const cashier = await mk(a.restaurant._id, 'cashier');
  return { a, b, manager, cashier, mk };
}
// verify(restaurantId, approverId, pin, requesterId)
const verify = (rid, id, pin, requester) => runWithTenant(rid, () => verifyApproverPin(id, pin, requester));
const pairRow = (approverId, requesterId) => runUnscoped(() => ApprovalAttempt.findOne({ approverId, requesterId }));
const fails = async (p) => p.then(() => null, (e) => e);
const lockAudits = (approverId) => runUnscoped(() => AuditLog.countDocuments({ action: 'auth.pin_locked', entityId: approverId }));

test('returns the approver for the right PIN', async () => {
  const { a, manager, cashier } = await world();
  const got = await verify(a.restaurant._id, manager._id, '2468', cashier._id);
  expect(String(got._id)).toBe(String(manager._id));
});

test('an owner can approve too', async () => {
  const { a, mk, cashier } = await world();
  const owner = await mk(a.restaurant._id, 'owner');
  expect(await verify(a.restaurant._id, owner._id, '2468', cashier._id)).toBeTruthy();
});

test('the requester is mandatory (an undefined one would otherwise match every pair)', async () => {
  const { a, manager } = await world();
  await expect(verify(a.restaurant._id, manager._id, '2468', undefined)).rejects.toThrow(/requesterId/);
});

test('wrong PIN → 401 and counts a strike on the pair; the 3rd strike locks the pair for 5 minutes (even the right PIN is then refused)', async () => {
  const { a, manager, cashier } = await world();
  for (let i = 1; i < MAX_PIN_STRIKES; i++) {
    const e = await fails(verify(a.restaurant._id, manager._id, '0000', cashier._id));
    expect(e).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });
    expect((await pairRow(manager._id, cashier._id)).failedAttempts).toBe(i);
  }
  const third = await fails(verify(a.restaurant._id, manager._id, '0000', cashier._id));
  expect(third).toMatchObject({ status: 401, code: 'INVALID_CREDENTIALS' });

  const locked = await fails(verify(a.restaurant._id, manager._id, '2468', cashier._id));
  expect(locked).toMatchObject({ status: 429, code: 'PIN_LOCKED' });
  const row = await pairRow(manager._id, cashier._id);
  expect(row.lockedUntil.getTime()).toBeGreaterThan(Date.now() + 4 * 60 * 1000);
  expect(await lockAudits(manager._id)).toBe(1);
  const audit = await runUnscoped(() => AuditLog.findOne({ action: 'auth.pin_locked' }));
  expect(String(audit.actorId)).toBe(String(cashier._id)); // the person who typed the wrong PINs, not the approver
  expect(audit).toMatchObject({ entity: 'user' });
  expect(String(audit.entityId)).toBe(String(manager._id));
});

test('KEY CASE: cashier A locking themselves out of manager M does not stop cashier B, or M at their own screen', async () => {
  const { a, manager, cashier, mk } = await world();
  const cashierB = await mk(a.restaurant._id, 'cashier');
  for (let i = 0; i < MAX_PIN_STRIKES; i++) await fails(verify(a.restaurant._id, manager._id, '0000', cashier._id));
  expect(await fails(verify(a.restaurant._id, manager._id, '2468', cashier._id))).toMatchObject({ status: 429, code: 'PIN_LOCKED' }); // A is locked out of M
  expect(String((await verify(a.restaurant._id, manager._id, '2468', cashierB._id))._id)).toBe(String(manager._id)); // B is not
  expect(String((await verify(a.restaurant._id, manager._id, '2468', manager._id))._id)).toBe(String(manager._id)); // M on their own device is not
  expect((await pairRow(manager._id, cashier._id)).lockedUntil).not.toBeNull();
  expect(await pairRow(manager._id, cashierB._id)).toMatchObject({ failedAttempts: 0, lockedUntil: null });
});

test('the lock is per pair on the other axis too: the same cashier can still use another approver', async () => {
  const { a, manager, cashier, mk } = await world();
  const owner = await mk(a.restaurant._id, 'owner');
  for (let i = 0; i < MAX_PIN_STRIKES; i++) await fails(verify(a.restaurant._id, manager._id, '0000', cashier._id));
  expect(String((await verify(a.restaurant._id, owner._id, '2468', cashier._id))._id)).toBe(String(owner._id));
});

test('the lock expires; a correct PIN afterwards works and clears the state', async () => {
  const { a, manager, cashier } = await world();
  await runUnscoped(() =>
    ApprovalAttempt.create({ restaurantId: a.restaurant._id, approverId: manager._id, requesterId: cashier._id, failedAttempts: MAX_PIN_STRIKES, lockedUntil: new Date(Date.now() - 1000), lastAttemptAt: new Date() }),
  );
  expect(await verify(a.restaurant._id, manager._id, '2468', cashier._id)).toBeTruthy();
  const row = await pairRow(manager._id, cashier._id);
  expect(row.failedAttempts).toBe(0);
  expect(row.lockedUntil).toBeNull();
});

test('a lock still running keeps refusing, with or without the right PIN', async () => {
  const { a, manager, cashier } = await world();
  await runUnscoped(() =>
    ApprovalAttempt.create({ restaurantId: a.restaurant._id, approverId: manager._id, requesterId: cashier._id, failedAttempts: MAX_PIN_STRIKES, lockedUntil: new Date(Date.now() + 60_000), lastAttemptAt: new Date() }),
  );
  for (const pin of ['2468', '0000']) expect(await fails(verify(a.restaurant._id, manager._id, pin, cashier._id))).toMatchObject({ status: 429, code: 'PIN_LOCKED' });
});

test('a pair left at the strike limit with no lock written (a dying request) heals after the lock time instead of sticking forever', async () => {
  const { a, manager, cashier } = await world();
  await runUnscoped(() =>
    ApprovalAttempt.create({ restaurantId: a.restaurant._id, approverId: manager._id, requesterId: cashier._id, failedAttempts: MAX_PIN_STRIKES, lockedUntil: null, lastAttemptAt: new Date(Date.now() - 6 * 60 * 1000) }),
  );
  expect(await verify(a.restaurant._id, manager._id, '2468', cashier._id)).toBeTruthy();
});

test('a correct PIN resets earlier strikes', async () => {
  const { a, manager, cashier } = await world();
  await fails(verify(a.restaurant._id, manager._id, '1111', cashier._id));
  await fails(verify(a.restaurant._id, manager._id, '1111', cashier._id));
  await verify(a.restaurant._id, manager._id, '2468', cashier._id);
  await fails(verify(a.restaurant._id, manager._id, '1111', cashier._id));
  expect((await pairRow(manager._id, cashier._id)).failedAttempts).toBe(1);
});

test('wrong PINs never touch the approver’s own user document', async () => {
  const { a, manager, cashier } = await world();
  for (let i = 0; i < MAX_PIN_STRIKES; i++) await fails(verify(a.restaurant._id, manager._id, '0000', cashier._id));
  const raw = (await runUnscoped(() => User.collection.findOne({ _id: manager._id })));
  expect(raw).not.toHaveProperty('approvalFailedAttempts');
  expect(raw).not.toHaveProperty('approvalLockedUntil');
});

test('another manager is unaffected by strikes against this one', async () => {
  const { a, manager, cashier, mk } = await world();
  const other = await mk(a.restaurant._id, 'manager');
  for (let i = 0; i < MAX_PIN_STRIKES; i++) await fails(verify(a.restaurant._id, manager._id, '0000', cashier._id));
  expect(await verify(a.restaurant._id, other._id, '2468', cashier._id)).toBeTruthy();
});

test.each([
  ['inactive approver', (a, mk) => mk(a.restaurant._id, 'manager', { isActive: false })],
  ['cashier (not an approver role)', (a, mk) => mk(a.restaurant._id, 'cashier')],
  ['waiter (login PIN is not an approval PIN)', (a, mk) => mk(a.restaurant._id, 'waiter')],
  ['approver of another restaurant', (a, mk, b) => mk(b.restaurant._id, 'manager')],
])('rejects %s with 404, even with the right PIN, and records nothing', async (_n, make) => {
  const { a, b, mk, cashier } = await world();
  const who = await make(a, mk, b);
  expect(await fails(verify(a.restaurant._id, who._id, '2468', cashier._id))).toMatchObject({ status: 404 });
  expect(await runUnscoped(() => ApprovalAttempt.countDocuments())).toBe(0);
});

test('an unknown approver id is 404', async () => {
  const { a, cashier } = await world();
  expect(await fails(verify(a.restaurant._id, '64b7f0c2a1b2c3d4e5f60718', '2468', cashier._id))).toMatchObject({ status: 404 });
});

test('a different tenant’s approver stays a 404, and the other tenant’s requester rows are invisible to this one', async () => {
  const { a, b, mk, cashier } = await world();
  const bManager = await mk(b.restaurant._id, 'manager');
  const bCashier = await mk(b.restaurant._id, 'cashier');
  for (let i = 0; i < MAX_PIN_STRIKES; i++) await fails(verify(b.restaurant._id, bManager._id, '0000', bCashier._id));
  expect(await fails(verify(a.restaurant._id, bManager._id, '2468', cashier._id))).toMatchObject({ status: 404 });
  expect(await fails(verify(a.restaurant._id, bManager._id, '2468', bCashier._id))).toMatchObject({ status: 404 }); // not even with their ids
  expect(await runWithTenant(a.restaurant._id, () => ApprovalAttempt.countDocuments())).toBe(0);
});

test('an approver with no PIN set can never be verified, and strikes still count', async () => {
  const { a, mk, cashier } = await world();
  const noPin = await mk(a.restaurant._id, 'manager', { pinHash: undefined });
  expect(await fails(verify(a.restaurant._id, noPin._id, '2468', cashier._id))).toMatchObject({ status: 401 });
  expect((await pairRow(noPin._id, cashier._id)).failedAttempts).toBe(1);
});

test('concurrent wrong guesses cannot exceed the strike limit unnoticed', async () => {
  const { a, manager, cashier } = await world();
  await Promise.all(Array.from({ length: 6 }, () => fails(verify(a.restaurant._id, manager._id, '0000', cashier._id))));
  const row = await pairRow(manager._id, cashier._id);
  expect(row.lockedUntil).not.toBeNull();
  expect(row.failedAttempts).toBe(MAX_PIN_STRIKES); // refused requests never push the counter past the limit
  expect(await fails(verify(a.restaurant._id, manager._id, '2468', cashier._id))).toMatchObject({ status: 429 });
});

test('a burst of parallel guesses is capped at the strike limit PER PAIR, and that pair is then locked even for the right PIN', async () => {
  const { a, manager, cashier } = await world();
  const results = await Promise.all(Array.from({ length: 40 }, () => fails(verify(a.restaurant._id, manager._id, '0000', cashier._id))));
  const compared = results.filter((e) => e?.status === 401).length;
  expect(compared).toBeLessThanOrEqual(MAX_PIN_STRIKES); // the other 37+ were refused WITHOUT a PIN comparison
  expect(results.filter((e) => e?.status === 429).length).toBeGreaterThanOrEqual(40 - MAX_PIN_STRIKES);
  expect(await fails(verify(a.restaurant._id, manager._id, '2468', cashier._id))).toMatchObject({ status: 429, code: 'PIN_LOCKED' });
  expect(await lockAudits(manager._id)).toBe(1);
});

describe('the per-approver brake against distributed guessing', () => {
  const lockedPairs = async (a, manager, mk, n) => {
    const requesters = [];
    for (let i = 0; i < n; i++) {
      const r = await mk(a.restaurant._id, 'cashier');
      requesters.push(r);
      for (let k = 0; k < MAX_PIN_STRIKES; k++) await fails(verify(a.restaurant._id, manager._id, '0000', r._id));
    }
    return requesters;
  };

  test(`${APPROVER_BRAKE_LIMIT / MAX_PIN_STRIKES} different requesters each at the strike limit lock the approver for EVERYONE, even with the right PIN`, async () => {
    const { a, manager, cashier, mk } = await world();
    await lockedPairs(a, manager, mk, APPROVER_BRAKE_LIMIT / MAX_PIN_STRIKES);
    expect(await fails(verify(a.restaurant._id, manager._id, '2468', cashier._id))).toMatchObject({ status: 429, code: 'PIN_LOCKED' }); // a fresh cashier
    expect(await fails(verify(a.restaurant._id, manager._id, '2468', manager._id))).toMatchObject({ status: 429, code: 'PIN_LOCKED' }); // the manager too
  });

  test('one fewer than the limit does not trip it', async () => {
    const { a, manager, cashier, mk } = await world();
    await lockedPairs(a, manager, mk, APPROVER_BRAKE_LIMIT / MAX_PIN_STRIKES - 1);
    expect(String((await verify(a.restaurant._id, manager._id, '2468', cashier._id))._id)).toBe(String(manager._id));
  });

  test('a single requester hammering cannot trip it: their counter stops at the limit however many requests they send', async () => {
    const { a, manager, cashier } = await world();
    await Promise.all(Array.from({ length: 60 }, () => fails(verify(a.restaurant._id, manager._id, '0000', cashier._id))));
    const other = await runUnscoped(() => User.create({ restaurantId: a.restaurant._id, name: 'c2', role: 'cashier', email: 'c2@x.test', passwordHash: 'x' }));
    expect(String((await verify(a.restaurant._id, manager._id, '2468', other._id))._id)).toBe(String(manager._id));
  });

  test('it lapses by itself once the attempts are older than the window', async () => {
    const { a, manager, cashier, mk } = await world();
    await lockedPairs(a, manager, mk, APPROVER_BRAKE_LIMIT / MAX_PIN_STRIKES);
    await runUnscoped(() => ApprovalAttempt.updateMany({ approverId: manager._id }, { $set: { lastAttemptAt: new Date(Date.now() - APPROVER_BRAKE_WINDOW_MS - 1000) } }));
    expect(String((await verify(a.restaurant._id, manager._id, '2468', cashier._id))._id)).toBe(String(manager._id));
  });

  test('it is per approver: another manager is not affected', async () => {
    const { a, manager, cashier, mk } = await world();
    const other = await mk(a.restaurant._id, 'manager');
    await lockedPairs(a, manager, mk, APPROVER_BRAKE_LIMIT / MAX_PIN_STRIKES);
    expect(String((await verify(a.restaurant._id, other._id, '2468', cashier._id))._id)).toBe(String(other._id));
  });
});

test('cumulative brake: 9 wrong PINs over several streaks lock the pair for an hour, and every further wrong PIN is audited (security audit M2)', async () => {
  const { a, manager, cashier } = await world();
  const wrong = () => fails(verify(a.restaurant._id, manager._id, '0000', cashier._id));
  const unlock = () => runUnscoped(() => ApprovalAttempt.updateOne({ approverId: manager._id, requesterId: cashier._id }, { $set: { lockedUntil: null, failedAttempts: 0 } }));
  // Three streaks of three wrong PINs, the 5-minute lock "waited out" between them (simulated): 9 in total.
  for (let streak = 0; streak < 3; streak++) {
    for (let i = 0; i < MAX_PIN_STRIKES; i++) expect(await wrong()).toMatchObject({ status: 401 });
    if (streak < 2) await unlock(); // not after the last one: that is the hour-long lock we want to look at
  }
  const row = await pairRow(manager._id, cashier._id);
  expect(row.dayFailures).toBe(DAILY_PIN_LIMIT);
  expect(row.lockedUntil.getTime() - Date.now()).toBeGreaterThan(30 * 60 * 1000); // an hour, not 5 minutes
  expect(await fails(verify(a.restaurant._id, manager._id, '2468', cashier._id))).toMatchObject({ status: 429, code: 'PIN_LOCKED' });
  const audit = await runUnscoped(() => AuditLog.findOne({ action: 'auth.pin_locked', entityId: manager._id, 'after.reason': 'daily_limit' }));
  expect(audit).toBeTruthy();
  // A correct PIN after the lock lapses works, and does not erase the day's tally.
  await unlock();
  expect(await verify(a.restaurant._id, manager._id, '2468', cashier._id)).toBeTruthy();
  expect((await pairRow(manager._id, cashier._id)).dayFailures).toBe(DAILY_PIN_LIMIT);
});

test('the daily tally restarts after 24 hours', async () => {
  const { a, manager, cashier } = await world();
  for (let i = 0; i < 2; i++) await fails(verify(a.restaurant._id, manager._id, '0000', cashier._id));
  await runUnscoped(() => ApprovalAttempt.updateOne({ approverId: manager._id, requesterId: cashier._id }, { $set: { dayStart: new Date(Date.now() - 25 * 3600_000), lastAttemptAt: new Date(Date.now() - 25 * 3600_000) } }));
  await fails(verify(a.restaurant._id, manager._id, '0000', cashier._id));
  expect((await pairRow(manager._id, cashier._id)).dayFailures).toBe(1);
});
