import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { ApprovalAttempt } from '../models/ApprovalAttempt.js';
import { AuditLog } from '../models/AuditLog.js';
import { APPROVER_ROLES } from '../models/enums.js';
import { notFound, unauthorized, tooMany } from './errors.js';

export const MAX_PIN_STRIKES = 3;
export const PIN_LOCK_MS = 5 * 60 * 1000;
// Brake against distributed guessing (many requesters, one approver): this many reserved attempts within the window
// refuse EVERY requester for that approver until the window passes or the owner resets the approver's PIN.
export const APPROVER_BRAKE_WINDOW_MS = 15 * 60 * 1000;
export const APPROVER_BRAKE_LIMIT = 12;

const DUMMY_HASH = bcrypt.hashSync('not-a-real-pin', env.BCRYPT_COST);
const locked = () => tooMany('Too many wrong PINs, approvals are locked for a few minutes', 'PIN_LOCKED');

/**
 * "Manager PIN at the counter": verify that `approverId` (an active owner/manager of the CURRENT
 * tenant) knows their approval PIN. Used by refund approve/deny, where the session user (`requesterId`)
 * is the cashier and the approver is picked from a dropdown on the same device.
 *
 * - Unknown / other-tenant / inactive / non-approver approver → 404 (nothing is revealed).
 * - Strikes and the lock belong to the PAIR (approver, requester) (models/ApprovalAttempt.js): a locked pair → 429
 *   PIN_LOCKED, even for the right PIN. Only that requester is locked out of that approver; the approver, and every other
 *   requester (or the approver at their own screen), are unaffected. Only the owner can lock an approver out for everyone
 *   (by deactivating them or resetting their PIN, which also clears every pair).
 * - Wrong PIN → 401 INVALID_CREDENTIALS; the 3rd wrong PIN locks the pair for 5 minutes (audited as auth.pin_locked,
 *   actor = requester, entity = approver). A correct PIN resets the pair.
 * - Global brake: if the strikes of all requesters against this approver within the last 15 minutes add up to 12 or
 *   more, every requester gets 429 PIN_LOCKED for this approver until they age out or the owner resets the approver's PIN
 *   (users.service resetPin deletes the pair rows). Only reachable by 4+ different accounts all guessing.
 * Must run inside a tenant context. Returns the approver document.
 */
export async function verifyApproverPin(approverId, pin, requesterId) {
  if (!requesterId) throw new Error('verifyApproverPin needs the requesterId (strikes are counted per approver+requester)');
  const now = new Date();
  const approver = await User.findOne({ _id: approverId, isActive: true, role: { $in: APPROVER_ROLES } }).select('+pinHash');
  if (!approver) throw notFound();

  const sinceWindow = new Date(now.getTime() - APPROVER_BRAKE_WINDOW_MS);
  const [recent] = await ApprovalAttempt.aggregate([
    { $match: { approverId: approver._id, lastAttemptAt: { $gte: sinceWindow } } },
    { $group: { _id: null, n: { $sum: '$failedAttempts' } } },
  ]);
  if ((recent?.n ?? 0) >= APPROVER_BRAKE_LIMIT) throw locked();

  const pair = { approverId: approver._id, requesterId };
  // Make sure the pair's row exists (a lost insert race is fine: the row is there), and let an expired lock lapse. The second
  // case below is a pair left at the limit with no lock written (the request that reserved the last strike died): it heals too.
  try {
    await ApprovalAttempt.updateOne(pair, { $setOnInsert: { failedAttempts: 0, lockedUntil: null, lastAttemptAt: null } }, { upsert: true });
  } catch (e) {
    if (e?.code !== 11000) throw e;
  }
  await ApprovalAttempt.updateOne(
    {
      ...pair,
      $or: [
        { lockedUntil: { $lte: now } },
        { lockedUntil: null, failedAttempts: { $gte: MAX_PIN_STRIKES }, lastAttemptAt: { $lte: new Date(now.getTime() - PIN_LOCK_MS) } },
      ],
    },
    { $set: { failedAttempts: 0, lockedUntil: null } },
  );

  // Reserve an attempt BEFORE comparing, in one atomic step that also refuses a locked pair.
  // Counting after the compare would let a burst of parallel guesses all pass the lock check first
  // and brute-force the PIN; reserving first caps every burst at MAX_PIN_STRIKES comparisons per pair.
  // The counter never goes past the limit, so a flood of refused requests cannot inflate the per-approver brake.
  const row = await ApprovalAttempt.findOneAndUpdate(
    { ...pair, lockedUntil: null, failedAttempts: { $lt: MAX_PIN_STRIKES } },
    { $inc: { failedAttempts: 1 }, $set: { lastAttemptAt: now } },
    { returnDocument: 'after' },
  );
  // Nothing matched: the pair is locked, or all its allowed attempts are already in flight. Refused without a comparison.
  if (!row) throw locked();

  const ok = await bcrypt.compare(String(pin), approver.pinHash || DUMMY_HASH);
  if (ok && approver.pinHash) {
    await ApprovalAttempt.updateOne(pair, { $set: { failedAttempts: 0, lockedUntil: null } });
    return approver;
  }

  // Exactly one request of a streak reserves the MAX-th attempt, so the lock is set and audited once.
  if (row.failedAttempts === MAX_PIN_STRIKES) {
    await ApprovalAttempt.updateOne({ ...pair, lockedUntil: null }, { $set: { lockedUntil: new Date(Date.now() + PIN_LOCK_MS) } });
    await AuditLog.create({
      restaurantId: approver.restaurantId,
      actorId: requesterId,
      action: 'auth.pin_locked',
      entity: 'user',
      entityId: approver._id,
    });
  }
  throw unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
}
