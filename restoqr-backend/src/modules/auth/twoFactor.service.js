import crypto from 'node:crypto';
import { User } from '../../models/User.js';
import { AuditLog } from '../../models/AuditLog.js';
import { RefreshToken } from '../../models/RefreshToken.js';
import { runUnscoped } from '../../utils/tenantContext.js';
import { unauthorized, conflict, badRequest, unavailable, notFound } from '../../utils/errors.js';
import { generateSecret, verify, stepOf, otpauthUri } from '../../utils/totp.js';
import { seal, open, isSecretBoxConfigured } from '../../utils/secretBox.js';
import { startSession, registerFailure } from './auth.service.js';
import { verifyChallengeToken, revokeAllForUser } from './tokens.js';

const RECOVERY_CODES = 10;
const BAD_CODE = () => unauthorized('That code is not valid', 'TWO_FACTOR_INVALID');
const hashCode = (code) => crypto.createHash('sha256').update(code).digest('hex');
const normalise = (code) => String(code).replace(/-/g, '').toLowerCase();
const show = (hex) => hex.match(/.{4}/g).join('-');

function assertConfigured() {
  if (!isSecretBoxConfigured()) throw unavailable('Two-factor is not configured on this server', 'TWO_FACTOR_UNAVAILABLE');
}

const audit = (user, action, ip) =>
  AuditLog.create({ restaurantId: user.restaurantId ?? null, actorId: user._id, action, entity: 'user', entityId: user._id, ip });

/** Step 1 of enrolment: mint a seed and keep it sealed and inactive until a code proves the app has it. */
export function enroll(userId) {
  return runUnscoped(async () => {
    assertConfigured();
    const user = await User.findById(userId);
    if (!user || !user.isActive) throw unauthorized();
    if (user.totpEnabled) throw conflict('Two-factor is already enabled', 'TWO_FACTOR_ALREADY_ENABLED');
    const secret = generateSecret();
    await User.updateOne({ _id: user._id }, { totpSecret: seal(secret), totpLastStep: -1 });
    // The seed is shown exactly once, here. Nothing returns it again.
    return { secret, otpauthUri: otpauthUri({ secret, account: user.email ?? String(user._id) }) };
  });
}

/** Step 2: the first valid code switches it on, returns the recovery codes once, and starts a fresh session. */
export function activate(userId, code, ip) {
  return runUnscoped(async () => {
    assertConfigured();
    const user = await User.findById(userId).select('+totpSecret +totpLastStep');
    if (!user || !user.isActive) throw unauthorized();
    if (user.totpEnabled) throw conflict('Two-factor is already enabled', 'TWO_FACTOR_ALREADY_ENABLED');
    if (!user.totpSecret) throw badRequest('Start enrolment first', 'TWO_FACTOR_NOT_STARTED');
    if (user.lockedUntil && user.lockedUntil > new Date()) throw unauthorized('Account temporarily locked, try again later', 'ACCOUNT_LOCKED');

    const step = verify(open(user.totpSecret), code);
    if (step === null) {
      await registerFailure(user);
      throw BAD_CODE();
    }
    const codes = Array.from({ length: RECOVERY_CODES }, () => crypto.randomBytes(8).toString('hex'));
    user.totpEnabled = true;
    user.totpLastStep = step;
    user.recoveryCodes = codes.map((c) => ({ hash: hashCode(c), usedAt: null }));
    user.failedLoginAttempts = 0;
    await user.save();
    await revokeAllForUser(user._id); // sessions opened before the second factor existed end here
    await audit(user, 'auth.2fa_enable', ip);
    return { ...(await startSession(user)), recoveryCodes: codes.map(show) };
  });
}

/** Second step of a login: the challenge from the password step plus a code (or a recovery code). */
export function verifyLogin(challengeToken, code, ip) {
  return runUnscoped(async () => {
    assertConfigured();
    let payload;
    try {
      payload = verifyChallengeToken(challengeToken);
    } catch {
      throw unauthorized('Sign in again', 'CHALLENGE_INVALID');
    }
    const user = await User.findById(payload.sub).select('+totpSecret +totpLastStep +recoveryCodes');
    if (!user || !user.isActive || !user.totpEnabled || !user.totpSecret) throw unauthorized('Sign in again', 'CHALLENGE_INVALID');
    if (user.lockedUntil && user.lockedUntil > new Date()) throw unauthorized('Account temporarily locked, try again later', 'ACCOUNT_LOCKED');

    let ok = false;
    let usedRecovery = false;
    if (/^\d{6}$/.test(code)) {
      const step = verify(open(user.totpSecret), code, { afterStep: user.totpLastStep });
      // Conditional write: of two requests carrying the same code, only one can advance the step.
      if (step !== null) ok = (await User.updateOne({ _id: user._id, totpLastStep: { $lt: step } }, { totpLastStep: step }, { unscoped: true })).modifiedCount === 1;
    } else {
      const hash = hashCode(normalise(code));
      const spent = await User.updateOne(
        { _id: user._id, recoveryCodes: { $elemMatch: { hash, usedAt: null } } },
        { $set: { 'recoveryCodes.$.usedAt': new Date() } },
        { unscoped: true },
      );
      ok = usedRecovery = spent.modifiedCount === 1;
    }
    if (!ok) {
      await registerFailure(user);
      throw BAD_CODE();
    }
    await User.updateOne({ _id: user._id }, { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() }, { unscoped: true });
    if (usedRecovery) await audit(user, 'auth.2fa_recovery_used', ip);
    return startSession(user);
  });
}

/** Break-glass for a lost phone AND lost recovery codes, run from the server by whoever holds the database. */
export function resetTwoFactor(email) {
  return runUnscoped(async () => {
    const user = await User.findOne({ email: String(email).toLowerCase(), role: 'superadmin' });
    if (!user) throw notFound('No superadmin with that email');
    await User.updateOne(
      { _id: user._id },
      { totpEnabled: false, $unset: { totpSecret: 1, recoveryCodes: 1 }, totpLastStep: -1 },
      { unscoped: true },
    );
    await RefreshToken.updateMany({ userId: user._id, revokedAt: null }, { revokedAt: new Date() });
    await audit(user, 'auth.2fa_reset', null);
    return user._id;
  });
}

export const currentStep = (nowMs = Date.now()) => stepOf(nowMs);
