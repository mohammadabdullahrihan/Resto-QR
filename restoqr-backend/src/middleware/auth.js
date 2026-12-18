import { verifyAccessToken } from '../modules/auth/tokens.js';
import { runWithTenant, runUnscoped } from '../utils/tenantContext.js';
import { unauthorized, forbidden } from '../utils/errors.js';

/**
 * Verifies the access token, exposes req.user, and runs the rest of the request inside the
 * tenant context. restaurantId comes ONLY from the signed token; superadmin runs unscoped.
 */
export function authenticate(req, _res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(unauthorized());

  let payload;
  try {
    payload = verifyAccessToken(header.slice(7));
  } catch {
    return next(unauthorized('Invalid or expired token', 'TOKEN_INVALID'));
  }

  req.user = { id: payload.sub, role: payload.role, restaurantId: payload.restaurantId ?? null };

  if (req.user.role === 'superadmin') return runUnscoped(() => next());
  if (!req.user.restaurantId) return next(forbidden('No restaurant on token', 'NO_TENANT'));
  return runWithTenant(req.user.restaurantId, () => next());
}

export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    // Exact match only: list every role a route allows, e.g. requireRole('owner', 'manager').
    if (!roles.includes(req.user.role)) return next(forbidden('Insufficient role', 'ROLE_FORBIDDEN'));
    return next();
  };
