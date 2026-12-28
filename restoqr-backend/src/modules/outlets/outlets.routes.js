import { Router } from 'express';
import * as service from './outlets.service.js';
import { switchSchema, copyMenuSchema, rangeQuery } from './outlets.validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { outletSwitchLimiter } from '../../middleware/rateLimit.js';
import { REFRESH_COOKIE, cookieOptions } from '../auth/tokens.js';
import { wrap } from '../../utils/http.js';

// Outlet groups (D71). Owner only, and the tenant is the CURRENT outlet from the token. The other outlets of the group are reached
// only through the server-side group lookup in the service (the caller's own User.groupId), never through a tenant id sent by the client.
const router = Router();

router.use(authenticate, requireRole('owner'));

router.get(
  '/',
  wrap(async (req, res) => res.json({ outlets: await service.listOutlets(req.user) })),
);

router.post(
  '/switch',
  outletSwitchLimiter,
  validateBody(switchSchema),
  wrap(async (req, res) => {
    const session = await service.switchOutlet(req.user, req.body.restaurantId, req.ip);
    // Same response as login: the new access token and user in the body, the new refresh token in the httpOnly cookie.
    res.cookie(REFRESH_COOKIE, session.refresh.token, cookieOptions(session.refresh.expiresAt));
    res.json({ accessToken: session.accessToken, user: session.user });
  }),
);

router.get(
  '/overview',
  wrap(async (req, res) => res.json(await service.overview(req.user))),
);

router.get(
  '/report',
  validateQuery(rangeQuery),
  wrap(async (req, res) => res.json(await service.report(req.user, req.validatedQuery))),
);

router.post(
  '/copy-menu',
  validateBody(copyMenuSchema),
  wrap(async (req, res) => res.json(await service.copyMenu(req.user, req.body.fromRestaurantId, req.ip))),
);

export default router;
