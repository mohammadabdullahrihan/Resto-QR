import { rateLimit } from 'express-rate-limit';

const limited = (req, res) =>
  res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts, try again later' } });

const disabledInTest = () => process.env.NODE_ENV === 'test' && !process.env.TEST_RATE_LIMIT;

export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: disabledInTest,
  handler: limited,
});

// Password login: 10 failures / 15 min per IP (per-account lockout is enforced separately).
export const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: disabledInTest,
  handler: limited,
});

// PIN login: 5 wrong PINs -> 5 minute lock, keyed by restaurant slug + IP.
export const pinLimiter = rateLimit({
  windowMs: 5 * 60_000,
  limit: 5,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${String(req.body?.restaurantSlug ?? '').toLowerCase()}|${req.ip}`,
  skip: disabledInTest,
  handler: limited,
});

// Public QR entry (menu load): generous, but bounded per IP so the endpoint cannot be used to
// enumerate QR tokens. A real token has 128 bits, so this is defence in depth.
export const publicEntryLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: disabledInTest,
  handler: limited,
});

// Customer order submission: 10 per 10 minutes per (client IP, table). Must run AFTER authenticateTable.
export const publicOrderLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}|${req.table?.id ?? 'none'}`,
  skip: disabledInTest,
  handler: limited,
});

// Refund approve/deny: 10 failed attempts / 5 min per logged-in user. The approver's own 3-strike lock
// protects the PIN; this stops one cashier session from hammering approvers (or locking them out) all day.
export const approvalLimiter = rateLimit({
  windowMs: 5 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `approval|${req.user?.id}`,
  skip: disabledInTest,
  handler: limited,
});
