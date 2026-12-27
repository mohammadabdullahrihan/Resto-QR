import { Router } from 'express';
import * as service from './auth.service.js';
import * as twoFactor from './twoFactor.service.js';
import * as google from './google.service.js';
import { googleLoginSchema, googleRegisterSchema } from './google.validation.js';
import { loginSchema, pinLoginSchema, changePasswordSchema, twoFactorVerifySchema, twoFactorActivateSchema } from './auth.validation.js';
import { validateBody } from '../../middleware/validate.js';
import { authenticateAllowLimited, requireRole } from '../../middleware/auth.js';
import { loginLimiter, pinLimiter, pinRestaurantLimiter, googleLimiter, registerLimiter } from '../../middleware/rateLimit.js';
import { REFRESH_COOKIE, cookieOptions } from './tokens.js';
import { unauthorized, AppError } from '../../utils/errors.js';

const router = Router();

function respond(res, session, status = 200) {
  // Password right, second factor still owed: no cookie, no access token, only the challenge.
  if (session.twoFactorRequired) return res.json({ twoFactorRequired: true, challengeToken: session.challengeToken });
  res.cookie(REFRESH_COOKIE, session.refresh.token, cookieOptions(session.refresh.expiresAt));
  res.status(status).json({ accessToken: session.accessToken, user: session.user, ...(session.recoveryCodes && { recoveryCodes: session.recoveryCodes }) });
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.post(
  '/login',
  loginLimiter,
  validateBody(loginSchema),
  wrap(async (req, res) => respond(res, await service.loginWithPassword(req.body.email, req.body.password))),
);

// Google sign-in (D54). The config is public (the web values are public by design); the two POSTs verify the Firebase ID token and the Turnstile token.
router.get('/google/config', (_req, res) => res.json(google.publicGoogleConfig()));

router.post(
  '/google',
  googleLimiter,
  validateBody(googleLoginSchema),
  wrap(async (req, res) => respond(res, await google.googleLogin(req.body, req.ip))),
);

router.post(
  '/google/register',
  registerLimiter,
  validateBody(googleRegisterSchema),
  wrap(async (req, res) => respond(res, await google.googleRegister(req.body, req.ip), 201)),
);

router.post(
  '/pin-login',
  pinLimiter,
  pinRestaurantLimiter,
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

router.post(
  '/2fa/verify',
  loginLimiter,
  validateBody(twoFactorVerifySchema),
  wrap(async (req, res) => respond(res, await twoFactor.verifyLogin(req.body.challengeToken, req.body.code, req.ip))),
);

// Enrolment is reachable with the limited session that production gives a superadmin who has no 2FA yet.
const enrolOnly = (req, _res, next) =>
  req.user.limited === 'password' ? next(new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'You must change your temporary password first')) : next();

router.post(
  '/2fa/enroll',
  loginLimiter,
  authenticateAllowLimited,
  requireRole('superadmin'),
  enrolOnly,
  wrap(async (req, res) => res.json(await twoFactor.enroll(req.user.id))),
);

router.post(
  '/2fa/activate',
  loginLimiter,
  authenticateAllowLimited,
  requireRole('superadmin'),
  enrolOnly,
  validateBody(twoFactorActivateSchema),
  wrap(async (req, res) => respond(res, await twoFactor.activate(req.user.id, req.body.code, req.ip))),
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
