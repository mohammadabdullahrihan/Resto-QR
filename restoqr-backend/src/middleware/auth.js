import { verifyAccessToken } from '../modules/auth/tokens.js';
import { runWithTenant, runUnscoped } from '../utils/tenantContext.js';
import { checkAccount } from '../utils/accountGuard.js';
import { AppError, unauthorized, forbidden } from '../utils/errors.js';

const LIMITED_ERRORS = {
  password: () => new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'You must change your temporary password first'),
  '2fa': () => new AppError(403, 'TWO_FACTOR_SETUP_REQUIRED', 'Two-factor authentication must be set up first'),
};

function build({ allowLimited }) {
  /**
   * Verifies the access token, re-checks that the user and restaurant are still active, exposes
   * req.user, and runs the rest of the request inside the tenant context. restaurantId comes ONLY
   * from the signed token; superadmin runs unscoped.
   */
  const authenticate = async function authenticate(req, _res, next) {
    try {
      const header = req.headers.authorization;
      if (!header?.startsWith('Bearer ')) return next(unauthorized());

      let payload;
      try {
        payload = verifyAccessToken(header.slice(7));
      } catch {
        return next(unauthorized('Invalid or expired token', 'TOKEN_INVALID'));
      }

      req.user = { id: payload.sub, role: payload.role, restaurantId: payload.restaurantId ?? null, limited: payload.lim ?? null };

      if (req.user.role !== 'superadmin' && !req.user.restaurantId) return next(forbidden('No restaurant on token', 'NO_TENANT'));

      const state = await checkAccount(req.user.id, req.user.restaurantId, req.user.role);
      if (state === 'user_inactive') return next(unauthorized('Account disabled', 'TOKEN_INVALID'));
      if (state === 'role_changed') return next(unauthorized('Your role changed, please refresh your session', 'TOKEN_INVALID'));
      if (state === 'tenant_mismatch') return next(unauthorized('Invalid token', 'TOKEN_INVALID'));
      if (state === 'restaurant_missing') return next(forbidden('Restaurant not found', 'NO_TENANT'));
      if (state === 'restaurant_suspended') return next(forbidden('This restaurant account is suspended', 'ACCOUNT_SUSPENDED'));

      if (req.user.limited && !allowLimited) return next((LIMITED_ERRORS[req.user.limited] ?? LIMITED_ERRORS.password)());

      if (req.user.role === 'superadmin') return runUnscoped(() => next());
      return runWithTenant(req.user.restaurantId, () => next());
    } catch (err) {
      return next(err);
    }
  };
  authenticate.meta = { auth: allowLimited ? 'staff-limited' : 'staff' }; // read by utils/routeTable.js (docs/api.md)
  return authenticate;
}

/** Normal staff authentication. Rejects limited sessions (temporary password / 2FA not set up). */
export const authenticate = build({ allowLimited: false });
/** Only for the few endpoints that let a limited session resolve its restriction (and /me). */
export const authenticateAllowLimited = build({ allowLimited: true });

export const requireRole = (...roles) => {
  const check = (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    // Exact match only: list every role a route allows, e.g. requireRole('owner', 'manager').
    if (!roles.includes(req.user.role)) return next(forbidden('Insufficient role', 'ROLE_FORBIDDEN'));
    return next();
  };
  check.meta = { roles }; // read by utils/routeTable.js (docs/api.md)
  return check;
};
