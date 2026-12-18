import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { APPROVER_ROLES } from '../models/enums.js';
import { notFound, unauthorized, tooMany } from './errors.js';

export const MAX_PIN_STRIKES = 3;
export const PIN_LOCK_MS = 5 * 60 * 1000;

const DUMMY_HASH = bcrypt.hashSync('not-a-real-pin', env.BCRYPT_COST);

/**
 * "Manager PIN at the counter": verify that `approverId` (an active owner/manager of the CURRENT
 * tenant) knows their approval PIN. Used by refund approve/deny, where the session user is the
 * cashier and the approver is picked from a dropdown on the same device.
 *
 * - Unknown / other-tenant / inactive / non-approver approver → 404 (nothing is revealed).
 * - Locked approver → 429 PIN_LOCKED, even for the right PIN.
 * - Wrong PIN → 401 INVALID_CREDENTIALS; the 3rd wrong PIN locks that approver for 5 minutes
 *   (audited as auth.pin_locked). A correct PIN resets the strike counter.
 * Must run inside a tenant context. Returns the approver document.
 */
export async function verifyApproverPin(approverId, pin) {
  const approver = await User.findOne({ _id: approverId, isActive: true, role: { $in: APPROVER_ROLES } }).select('+pinHash');
  if (!approver) throw notFound();

  if (approver.approvalLockedUntil && approver.approvalLockedUntil > new Date()) {
    throw tooMany('Too many wrong PINs, approvals are locked for a few minutes', 'PIN_LOCKED');
  }

  const ok = await bcrypt.compare(String(pin), approver.pinHash || DUMMY_HASH);
  if (ok && approver.pinHash) {
    if (approver.approvalFailedAttempts || approver.approvalLockedUntil) {
      await User.updateOne({ _id: approver._id }, { approvalFailedAttempts: 0, approvalLockedUntil: null });
    }
    return approver;
  }

  // Atomic increment so concurrent guesses cannot slip extra tries past the limit.
  const after = await User.findOneAndUpdate({ _id: approver._id }, { $inc: { approvalFailedAttempts: 1 } }, { returnDocument: 'after' });
  if (after.approvalFailedAttempts >= MAX_PIN_STRIKES) {
    await User.updateOne({ _id: approver._id }, { approvalFailedAttempts: 0, approvalLockedUntil: new Date(Date.now() + PIN_LOCK_MS) });
    await AuditLog.create({
      restaurantId: approver.restaurantId,
      actorId: approver._id,
      action: 'auth.pin_locked',
      entity: 'user',
      entityId: approver._id,
    });
  }
  throw unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
}
