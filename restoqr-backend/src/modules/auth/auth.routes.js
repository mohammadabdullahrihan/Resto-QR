import { Router } from 'express';
import * as service from './auth.service.js';
import { loginSchema, pinLoginSchema, changePasswordSchema } from './auth.validation.js';
import { validateBody } from '../../middleware/validate.js';
import { authenticateAllowLimited } from '../../middleware/auth.js';
import { loginLimiter, pinLimiter } from '../../middleware/rateLimit.js';
import { REFRESH_COOKIE, cookieOptions } from './tokens.js';
import { unauthorized } from '../../utils/errors.js';

const router = Router();

function respond(res, session) {
  res.cookie(REFRESH_COOKIE, session.refresh.token, cookieOptions(session.refresh.expiresAt));
  res.json({ accessToken: session.accessToken, user: session.user });
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.post(
  '/login',
  loginLimiter,
  validateBody(loginSchema),
  wrap(async (req, res) => respond(res, await service.loginWithPassword(req.body.email, req.body.password))),
);

router.post(
  '/pin-login',
  pinLimiter,
  validateBody(pinLoginSchema),
  wrap(async (req, res) => respond(res, await service.loginWithPin(req.body.restaurantSlug, req.body.pin))),
);

router.post(
  '/refresh',
  wrap(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) throw unauthorized('No refresh token', 'REFRESH_INVALID');
    respond(res, await service.rotateRefreshToken(token));
  }),
);

router.post(
  '/logout',
  wrap(async (req, res) => {
    await service.logout(req.cookies?.[REFRESH_COOKIE]);
    res.clearCookie(REFRESH_COOKIE, { ...cookieOptions(), expires: undefined });
    res.status(204).end();
  }),
);

router.post(
  '/change-password',
  loginLimiter,
  authenticateAllowLimited, // a user with a temporary password can reach this (and only this)
  validateBody(changePasswordSchema),
  wrap(async (req, res) => {
    respond(res, await service.changePassword(req.user.id, req.body.currentPassword, req.body.newPassword, req.ip));
  }),
);

router.get(
  '/me',
  authenticateAllowLimited,
  wrap(async (req, res) => {
    const user = await service.getCurrentUser(req.user.id);
    if (!user || !user.isActive) throw unauthorized();
    res.json({ user: service.publicUser(user) });
  }),
);

export default router;
