import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { User } from '../../models/User.js';
import { PIN_LOGIN_ROLES } from '../../models/enums.js';
import { toPublicUser } from '../../models/dto.js';
import { Restaurant } from '../../models/Restaurant.js';
import { RefreshToken } from '../../models/RefreshToken.js';
import { runUnscoped, runWithTenant } from '../../utils/tenantContext.js';
import { AuditLog } from '../../models/AuditLog.js';
import { unauthorized, forbidden, badRequest } from '../../utils/errors.js';
import {
  signAccessToken,
  issueRefreshToken,
  verifyRefreshToken,
  revokeFamily,
  revokeAllForUser,
  signChallengeToken,
} from './tokens.js';

const MAX_FAILED = 5;
const LOCK_MS = 5 * 60_000;
const INVALID = () => unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');

// Compared against when the account does not exist, so response time does not reveal which
// emails are registered.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', env.BCRYPT_COST);

export const hashSecret = (plain) => bcrypt.hash(plain, env.BCRYPT_COST);

async function assertRestaurantActive(user) {
  if (user.role === 'superadmin') return;
  const restaurant = await Restaurant.findById(user.restaurantId).select('subscriptionStatus');
  if (!restaurant) throw forbidden('Restaurant not found', 'NO_TENANT');
  if (restaurant.subscriptionStatus === 'suspended') {
    throw forbidden('This restaurant account is suspended', 'ACCOUNT_SUSPENDED');
  }
}

export async function startSession(user) {
  await assertRestaurantActive(user);
  const refresh = await issueRefreshToken(user);
  return {
    accessToken: signAccessToken(user),
    refresh,
    user: publicUser(user),
  };
}

export const publicUser = toPublicUser;

export async function registerFailure(user) {
  // Atomic: a burst of parallel wrong passwords each increments the SAME counter, so they cannot all read "0" and
  // never reach the limit. Whoever's increment reaches the limit sets the lock.
  const after = await User.findOneAndUpdate({ _id: user._id }, { $inc: { failedLoginAttempts: 1 } }, { returnDocument: 'after', unscoped: true });
  if (after && after.failedLoginAttempts >= MAX_FAILED) {
    await User.updateOne({ _id: user._id, failedLoginAttempts: { $gte: MAX_FAILED } }, { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MS) }, { unscoped: true });
  }
}

export function loginWithPassword(email, password) {
  return runUnscoped(async () => {
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user || !user.passwordHash) {
      await bcrypt.compare(password, DUMMY_HASH);
      throw INVALID();
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw unauthorized('Account temporarily locked, try again later', 'ACCOUNT_LOCKED');
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok || !user.isActive) {
      if (ok === false) await registerFailure(user);
      throw INVALID();
    }
    // Superadmin with two-factor: the password alone opens nothing. Failed attempts stay counted until
    // the second factor passes, so password + code guessing shares one lockout.
    if (user.role === 'superadmin' && user.totpEnabled && !env.DEV_SKIP_2FA) {
      return { twoFactorRequired: true, challengeToken: signChallengeToken(user._id) };
    }
    await User.updateOne(
      { _id: user._id },
      { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    );
    return startSession(user);
  });
}

export function loginWithPin(restaurantSlug, pin) {
  return runUnscoped(async () => {
    const restaurant = await Restaurant.findOne({ slug: restaurantSlug });
    if (!restaurant) {
      await bcrypt.compare(pin, DUMMY_HASH);
      throw INVALID();
    }
    // PINs are only unique within one restaurant, so lookup is always tenant-scoped.
    return runWithTenant(restaurant._id, async () => {
      const candidates = await User.find({
        role: { $in: PIN_LOGIN_ROLES },
        isActive: true,
        pinHash: { $exists: true, $ne: null },
      }).select('+pinHash');

      let match = null;
      for (const c of candidates) {
        if (await bcrypt.compare(pin, c.pinHash)) match = c;
      }
      if (!match) {
        if (!candidates.length) await bcrypt.compare(pin, DUMMY_HASH);
        throw INVALID();
      }
      await User.updateOne({ _id: match._id }, { lastLoginAt: new Date() });
      return startSession(match);
    });
  });
}

/** Rotate a refresh token. Reuse of an already-used token revokes the entire family. */
export function rotateRefreshToken(token) {
  return runUnscoped(async () => {
    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      throw unauthorized('Invalid refresh token', 'REFRESH_INVALID');
    }
    const record = await RefreshToken.findOne({ jti: payload.jti });
    if (!record || record.revokedAt || new Date(record.expiresAt) < new Date()) {
      throw unauthorized('Invalid refresh token', 'REFRESH_INVALID');
    }
    if (record.usedAt) {
      const withinGrace = Date.now() - new Date(record.usedAt).getTime() < env.REFRESH_REUSE_GRACE_SECONDS * 1000;
      if (!withinGrace) {
        await revokeFamily(record.familyId);
        throw unauthorized('Refresh token reuse detected', 'REFRESH_REUSED');
      }
      // Benign retry (the response carrying the new cookie never arrived): fall through and
      // issue another token in the same family.
    } else {
      // Atomic claim: only one concurrent request can mark it used.
      const claimed = await RefreshToken.findOneAndUpdate({ _id: record._id, usedAt: null }, { usedAt: new Date() });
      if (!claimed) {
        // Lost the race: another request claimed it between our read and our write. That is two tabs or two taps at
        // the same moment, not theft, so it gets the same grace as a retry. Only a claim older than the window is reuse.
        const now = await RefreshToken.findOne({ _id: record._id });
        const age = now?.usedAt ? Date.now() - new Date(now.usedAt).getTime() : Infinity;
        if (!now || now.revokedAt || age >= env.REFRESH_REUSE_GRACE_SECONDS * 1000) {
          await revokeFamily(record.familyId);
          throw unauthorized('Refresh token reuse detected', 'REFRESH_REUSED');
        }
      }
    }

    const user = await User.findById(record.userId);
    if (!user || !user.isActive) {
      await revokeFamily(record.familyId);
      throw unauthorized('Account disabled', 'REFRESH_INVALID');
    }
    await assertRestaurantActive(user);
    const refresh = await issueRefreshToken(user, record.familyId);
    return { accessToken: signAccessToken(user), refresh, user: publicUser(user) };
  });
}

export function logout(token) {
  return runUnscoped(async () => {
    if (!token) return;
    try {
      const payload = verifyRefreshToken(token);
      await revokeFamily(payload.fam);
    } catch {
      /* already invalid: nothing to revoke */
    }
  });
}

export const getCurrentUser = (id) => runUnscoped(() => User.findById(id));

/**
 * Change the signed-in user's own password. Requires the current password (also counts toward the
 * account lockout), clears `mustChangePassword`, ends every other session of the user, and starts
 * a fresh session for this device.
 */
export function changePassword(userId, currentPassword, newPassword, ip) {
  return runUnscoped(async () => {
    const user = await User.findById(userId).select('+passwordHash');
    if (!user || !user.isActive || !user.passwordHash) throw unauthorized();
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw unauthorized('Account temporarily locked, try again later', 'ACCOUNT_LOCKED');
    }
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      await registerFailure(user);
      throw INVALID();
    }
    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      throw badRequest('Validation failed', 'VALIDATION_ERROR', [
        { path: 'newPassword', message: 'must be different from the current password' },
      ]);
    }
    user.passwordHash = await hashSecret(newPassword);
    user.mustChangePassword = false;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await user.save();
    await revokeAllForUser(user._id);
    await AuditLog.create({
      restaurantId: user.restaurantId,
      actorId: user._id,
      action: 'auth.password_change',
      entity: 'user',
      entityId: user._id,
      ip,
    });
    return startSession(user);
  });
}
