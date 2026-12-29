import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { RefreshToken } from '../../models/RefreshToken.js';

export const REFRESH_COOKIE = 'rq_refresh';

// `lim` marks a LIMITED session: the holder may only reach the endpoints that resolve the
// restriction (e.g. 'password' = must change a temporary password first).
// A superadmin without two-factor is limited to enrolling it, once enforcement is on (production by default).
export const limitFor = (user) =>
  user.mustChangePassword ? 'password' : user.role === 'superadmin' && env.SUPERADMIN_2FA_REQUIRED && !user.totpEnabled ? '2fa' : null;

export function signAccessToken(user, { limited = limitFor(user) } = {}) {
  return jwt.sign(
    { role: user.role, restaurantId: user.restaurantId ? String(user.restaurantId) : null, ...(limited && { lim: limited }) },
    env.JWT_ACCESS_SECRET,
    { subject: String(user._id), expiresIn: env.ACCESS_TOKEN_TTL },
  );
}

// Proof that the password step of a two-factor login passed. Useless on its own: no role, so it is
// not an access token, and it is rejected by every authenticated route.
export const signChallengeToken = (userId) => jwt.sign({ typ: 'mfa' }, env.JWT_ACCESS_SECRET, { subject: String(userId), expiresIn: '5m' });

export function verifyChallengeToken(token) {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  if (payload.typ !== 'mfa' || !payload.sub) throw new Error('not a challenge token');
  return payload;
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  // Belt and braces: only real access tokens (they always carry a role) pass.
  if (!payload.sub || !payload.role || payload.typ) throw new Error('not an access token');
  return payload;
}

// ---- customer table-session token ------------------------------------------------------------
// Issued by GET /public/r/:slug/t/:qrToken. Carries no user, only the table it is bound to.
// `rot` is the table's qrRotatedAt (ms, 0 if never rotated) at issue time. Regenerating the QR
// changes it, which invalidates every earlier session exactly, with no clock comparison.
// `ge` is the table's guestEpoch (ms of the last table-session close, 0 if none) at issue time. Once the
// table's session closes (paid / idle), the epoch moves on and a token with an older `ge` is "stale":
// it may still read, but may not write (middleware/tableAuth.js requireFreshTable). Tokens issued
// before `ge` existed carry none and count as 0.
// `pid` (takeaway tables only, D98) is a random id of one visitor: their orders carry it, and it is all they may read or cancel.
export function signTableToken({ restaurantId, tableId, rot = 0, ge = 0, pid }) {
  return jwt.sign({ typ: 'table', restaurantId: String(restaurantId), tableId: String(tableId), rot, ge, ...(pid && { pid }) }, env.JWT_TABLE_SECRET, {
    expiresIn: env.TABLE_TOKEN_TTL,
  });
}

export function verifyTableToken(token) {
  const payload = jwt.verify(token, env.JWT_TABLE_SECRET, { algorithms: ['HS256'] });
  if (payload.typ !== 'table' || !payload.restaurantId || !payload.tableId || !Number.isFinite(payload.rot)) {
    throw new Error('not a table token');
  }
  if (payload.ge !== undefined && !Number.isFinite(payload.ge)) throw new Error('not a table token');
  if (payload.pid !== undefined && !/^[A-Za-z0-9_-]{16,40}$/.test(payload.pid)) throw new Error('not a table token');
  return { ...payload, ge: payload.ge ?? 0 };
}

export async function issueRefreshToken(user, familyId = crypto.randomUUID()) {
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  const token = jwt.sign({ fam: familyId }, env.JWT_REFRESH_SECRET, {
    subject: String(user._id),
    jwtid: jti,
    expiresIn: `${env.REFRESH_TOKEN_TTL_DAYS}d`,
  });
  await RefreshToken.create({ jti, familyId, userId: user._id, expiresAt });
  return { token, expiresAt };
}

export const verifyRefreshToken = (token) => jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] });

export const revokeFamily = (familyId) =>
  RefreshToken.updateMany({ familyId, revokedAt: null }, { revokedAt: new Date() });

export const revokeAllForUser = (userId) =>
  RefreshToken.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });

export const cookieOptions = (expiresAt) => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'strict',
  path: '/api/v1/auth',
  expires: expiresAt,
});

