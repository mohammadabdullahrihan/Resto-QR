import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const limited = (req, res) =>
  res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts, try again later' } });

const named = (limiter, label) => Object.assign(limiter, { meta: { limiter: label } }); // shown in docs/api.md

// Off in tests, and for `npm run seed:sample` (RATE_LIMIT_OFF=1) which replays ten days of trade through the API in seconds.
// Never off in production, whatever the variable says.
const disabledInTest = () =>
  (process.env.NODE_ENV === 'test' && !process.env.TEST_RATE_LIMIT) || (process.env.RATE_LIMIT_OFF === '1' && process.env.NODE_ENV !== 'production');

export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: disabledInTest,
  handler: limited,
});

// Password login: 10 failures / 15 min per IP (per-account lockout is enforced separately).
export const loginLimiter = named(
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: disabledInTest,
    handler: limited,
  }),
  'login: 10 failures / 15 min / IP',
);

// Google sign-in and self-registration (D54): the Google and Turnstile checks do the real work; this only bounds the cost per address.
export const googleLimiter = named(
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: disabledInTest,
    handler: limited,
  }),
  'Google sign-in: 20 / 15 min / IP',
);

export const registerLimiter = named(
  rateLimit({
    windowMs: 60 * 60_000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: disabledInTest,
    handler: limited,
  }),
  'self-registration: 5 / hour / IP',
);

// PIN login: 5 wrong PINs -> 5 minute lock, keyed by restaurant slug + IP.
export const pinLimiter = named(
  rateLimit({
    windowMs: 5 * 60_000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `${String(req.body?.restaurantSlug ?? '').toLowerCase()}|${ipKeyGenerator(req.ip)}`, // IPv6: a whole /56 counts as one client
    skip: disabledInTest,
    handler: limited,
  }),
  'PIN login: 5 failures / 5 min / restaurant+IP',
);

// PIN login, per restaurant (any IP): the restaurant code is public (it is in every QR link), so a distributed guesser
// is not slowed down by the per-IP limit above. 30 wrong PINs in 15 minutes for one restaurant refuses all PIN logins
// there until the window passes: the owner's email login and the staff already signed in are unaffected.
export const pinRestaurantLimiter = named(
  rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => String(req.body?.restaurantSlug ?? '').toLowerCase().slice(0, 80) || 'none',
    skip: disabledInTest,
    handler: limited,
  }),
  'PIN login: 30 failures / 15 min / restaurant',
);

// Upload signatures (Cloudinary): a signature is valid for about an hour, so do not hand them out in bulk.
export const uploadSignLimiter = named(
  rateLimit({
    windowMs: 10 * 60_000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `${req.user?.id ?? ipKeyGenerator(req.ip)}`,
    skip: disabledInTest,
    handler: limited,
  }),
  'upload signature: 30 / 10 min / user',
);

// Public QR entry (menu load): generous, but bounded per IP so the endpoint cannot be used to
// enumerate QR tokens. A real token has 128 bits, so this is defence in depth.
export const publicEntryLimiter = named(
  rateLimit({
    windowMs: 10 * 60_000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: disabledInTest,
    handler: limited,
  }),
  'QR entry: 120 / 10 min / IP',
);

// Public contact form (D43): 5 messages per hour per address (an IPv6 /56 counts as one client). Real visitors send one.
export const contactLimiter = named(
  rateLimit({
    windowMs: 60 * 60_000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: disabledInTest,
    handler: limited,
  }),
  'contact form: 5 / hour / IP',
);

// Site chat (D79). Opening a chat saves a lead, so it is held like the contact form (a little looser: a shared café connection has several visitors).
export const chatStartLimiter = named(
  rateLimit({
    windowMs: 60 * 60_000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: disabledInTest,
    handler: limited,
  }),
  'chat start: 10 / hour / IP',
);

// Site chat questions: every one can cost a model call, so bound them per address and (after the token is checked) per chat.
export const chatIpLimiter = named(
  rateLimit({
    windowMs: 60 * 60_000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: disabledInTest,
    handler: limited,
  }),
  'chat message: 30 / hour / IP',
);

// Must run AFTER the chat token is verified (it reads req.chat). Keyed by the lead the token is bound to, so starting over does not reset it.
export const chatTokenLimiter = named(
  rateLimit({
    windowMs: 60_000,
    limit: 8,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `chat|${req.chat?.inquiryId ?? ipKeyGenerator(req.ip)}`,
    skip: disabledInTest,
    handler: limited,
  }),
  'chat message: 8 / min / chat token',
);

// Customer order submission: 10 per 10 minutes per (client IP, table). Must run AFTER authenticateTable.
export const publicOrderLimiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${req.table?.id ?? 'none'}`,
  skip: disabledInTest,
  handler: limited,
});

// Refund approve/deny: 10 failed attempts / 5 min per logged-in user. The approver's own 3-strike lock
// protects the PIN; this stops one cashier session from hammering approvers (or locking them out) all day.
export const approvalLimiter = named(
  rateLimit({
    windowMs: 5 * 60_000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `approval|${req.user?.id}`,
    skip: disabledInTest,
    handler: limited,
  }),
  'approve/deny: 10 failures / 5 min / user',
);

// Outlet switch (D71): every switch mints a new session (a refresh-token row) and rewrites the user, so bound it per user. A real owner
// switches a few times an hour; the global API limiter alone (300 / min) would let a stuck client write thousands of rows.
export const outletSwitchLimiter = named(
  rateLimit({
    windowMs: 10 * 60_000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => `outlet-switch|${req.user?.id ?? ipKeyGenerator(req.ip)}`,
    skip: disabledInTest,
    handler: limited,
  }),
  'outlet switch: 30 / 10 min / user',
);
