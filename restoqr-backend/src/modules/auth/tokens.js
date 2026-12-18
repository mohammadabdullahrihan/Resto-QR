import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { RefreshToken } from '../../models/RefreshToken.js';

export const REFRESH_COOKIE = 'rq_refresh';

export function signAccessToken(user) {
  return jwt.sign(
    { role: user.role, restaurantId: user.restaurantId ? String(user.restaurantId) : null },
    env.JWT_ACCESS_SECRET,
    { subject: String(user._id), expiresIn: env.ACCESS_TOKEN_TTL },
  );
}

export const verifyAccessToken = (token) => jwt.verify(token, env.JWT_ACCESS_SECRET);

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

export const verifyRefreshToken = (token) => jwt.verify(token, env.JWT_REFRESH_SECRET);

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

