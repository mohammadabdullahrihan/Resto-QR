// Google sign-in through Firebase Authentication, and self-registration of a restaurant (D54).
//
// The browser signs in with the Firebase SDK and sends us the Firebase ID token. We never trust it until we have checked it
// against Google's published certificates (the documented way to verify a Firebase ID token with any JWT library), so no
// service-account key is needed and no new backend package. After that the user gets the same session as a password login.
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import mongoose from '../../config/mongoose.js';
import { env, isProd } from '../../config/env.js';
import { User } from '../../models/User.js';
import { Restaurant } from '../../models/Restaurant.js';
import { AuditLog } from '../../models/AuditLog.js';
import { runUnscoped } from '../../utils/tenantContext.js';
import { badRequest, conflict, notFound, unauthorized, unavailable } from '../../utils/errors.js';
import { startSession } from './auth.service.js';

const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const LOOKUP_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup';
const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_CERT_AGE_MS = 6 * 3_600_000;

// The network is one seam so tests can stand in for Google and Cloudflare.
let fetchImpl = (url, init) => fetch(url, init);
export const setFetchForTests = (fn) => {
  fetchImpl = fn ?? ((url, init) => fetch(url, init));
  certCache = { certs: null, expiresAt: 0 };
};

export const googleEnabled = () => Boolean(env.FIREBASE_PROJECT_ID && env.FIREBASE_API_KEY && env.FIREBASE_AUTH_DOMAIN);
export const captchaConfigured = () => Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);

/** What the SPA needs to start the Google popup. Public values only; the Turnstile secret never leaves the server. */
export function publicGoogleConfig() {
  if (!googleEnabled()) return { enabled: false, firebase: null, emailLink: false, turnstileSiteKey: null };
  return {
    enabled: true,
    firebase: {
      apiKey: env.FIREBASE_API_KEY,
      authDomain: env.FIREBASE_AUTH_DOMAIN,
      projectId: env.FIREBASE_PROJECT_ID,
      appId: env.FIREBASE_APP_ID ?? null,
    },
    emailLink: true,
    turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? null,
  };
}

const BAD_TOKEN = () => unauthorized('Google sign-in could not be verified', 'GOOGLE_TOKEN_INVALID');

// ---- Firebase ID token -----------------------------------------------------------------------

let certCache = { certs: null, expiresAt: 0 };

async function googleCerts(force = false) {
  if (!force && certCache.certs && certCache.expiresAt > Date.now()) return certCache.certs;
  let res;
  try {
    res = await fetchImpl(CERTS_URL, { signal: AbortSignal.timeout(5000) });
  } catch {
    throw unavailable('Google sign-in is temporarily unavailable', 'GOOGLE_DISABLED');
  }
  if (!res.ok) throw unavailable('Google sign-in is temporarily unavailable', 'GOOGLE_DISABLED');
  const certs = await res.json();
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers?.get?.('cache-control') ?? '')?.[1]);
  const ttl = Number.isFinite(maxAge) && maxAge > 0 ? Math.min(maxAge * 1000, MAX_CERT_AGE_MS) : 3_600_000;
  certCache = { certs, expiresAt: Date.now() + ttl };
  return certs;
}

/** Only an https Google photo address is kept; anything else (or a missing photo) is dropped. */
export const cleanAvatar = (url) =>
  typeof url === 'string' && url.length <= 500 && /^https:\/\/[a-z0-9.-]*googleusercontent\.com\//i.test(url) ? url : undefined;

/**
 * An email-link sign-in arrives as provider "password" (so does a real email and password account). Firebase's Email/Password
 * provider lets anyone, with only the public web key, create an account for ANY address with a password they choose; that account
 * becomes "verified" when the real owner later uses an email link, and the stranger could then sign in with the password.
 * So a "password" token is accepted only when Firebase says no password was ever set on that account (a pure email-link account).
 * Any failure of the check counts as a refusal.
 */
async function assertEmailLinkOnly(idToken, uid) {
  let res;
  try {
    res = await fetchImpl(`${LOOKUP_URL}?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw unavailable('Email sign-in is temporarily unavailable', 'GOOGLE_DISABLED');
  }
  if (!res.ok) throw BAD_TOKEN();
  const account = (await res.json())?.users?.[0];
  if (!account || account.localId !== uid || account.emailVerified !== true || account.passwordHash || account.passwordUpdatedAt) throw BAD_TOKEN();
}

/**
 * Check a Firebase ID token and return who signed in. Throws GOOGLE_TOKEN_INVALID for anything wrong with the token:
 * bad signature, wrong project, expired, not a Google sign-in, or an email Google has not verified.
 */
export async function verifyGoogleIdToken(idToken) {
  if (!googleEnabled()) throw unavailable('Google sign-in is not set up', 'GOOGLE_DISABLED');
  const decoded = jwt.decode(idToken, { complete: true });
  const kid = decoded?.header?.kid;
  if (!decoded || decoded.header.alg !== 'RS256' || typeof kid !== 'string') throw BAD_TOKEN();

  let certs = await googleCerts();
  if (!certs[kid]) certs = await googleCerts(true); // Google rotates keys: one refresh before giving up
  if (!certs[kid]) throw BAD_TOKEN();

  let payload;
  try {
    payload = jwt.verify(idToken, certs[kid], {
      algorithms: ['RS256'],
      audience: env.FIREBASE_PROJECT_ID,
      issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT_ID}`,
    });
  } catch {
    throw BAD_TOKEN();
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    payload.sub.length > 128 ||
    (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 60) ||
    !['google.com', 'password'].includes(payload.firebase?.sign_in_provider) ||
    payload.email_verified !== true ||
    !email ||
    email.length > 254
  ) {
    throw BAD_TOKEN();
  }
  if (payload.firebase.sign_in_provider === 'password') await assertEmailLinkOnly(idToken, payload.sub);
  return {
    uid: payload.sub,
    email,
    name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 80) : '',
    picture: cleanAvatar(payload.picture),
  };
}

// ---- Cloudflare Turnstile --------------------------------------------------------------------

/** Check the bot test. Off when Turnstile is not configured (development and tests); production cannot start that way. */
export async function verifyCaptcha(token, ip) {
  if (!captchaConfigured()) {
    if (isProd) throw unavailable('The check is not set up', 'CAPTCHA_UNAVAILABLE');
    return;
  }
  if (!token) throw badRequest('Please complete the check', 'CAPTCHA_FAILED');
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  if (ip) body.set('remoteip', ip);
  let result;
  try {
    const res = await fetchImpl(SITEVERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(5000) });
    result = await res.json();
  } catch {
    throw unavailable('The check is temporarily unavailable', 'CAPTCHA_UNAVAILABLE');
  }
  if (!result?.success) throw badRequest('The check did not pass', 'CAPTCHA_FAILED');
}

// ---- sign in ---------------------------------------------------------------------------------

async function findAccount(google) {
  const bySub = await User.findOne({ googleSub: google.uid }).select('+googleSub');
  if (bySub) return bySub;
  return User.findOne({ email: google.email }).select('+googleSub');
}

/**
 * Sign in an existing account. The account is found by its linked Google id, or (the first time) by the same Google-verified
 * email; either way a superadmin never gets in this way (password and second factor only), and an unknown address is not an account.
 */
export function googleLogin({ idToken, captchaToken }, ip) {
  return runUnscoped(async () => {
    await verifyCaptcha(captchaToken, ip);
    const google = await verifyGoogleIdToken(idToken);
    const user = await findAccount(google);
    if (!user || user.role === 'superadmin') throw notFound('No RestoQR account uses this Google address', 'GOOGLE_NOT_REGISTERED');
    if (!user.isActive) throw unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
    if (user.googleSub && user.googleSub !== google.uid) throw BAD_TOKEN(); // the email now belongs to another Google account

    const first = !user.googleSub;
    const update = { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null };
    const unset = {};
    if (first) update.googleSub = google.uid;
    if (google.picture) update.avatarUrl = google.picture;
    // A temporary password nobody has changed is void once the owner proves the address with Google.
    if (user.mustChangePassword) {
      update.mustChangePassword = false;
      unset.passwordHash = 1;
    }
    await User.updateOne({ _id: user._id }, { $set: update, ...(Object.keys(unset).length && { $unset: unset }) });
    if (first) {
      await AuditLog.create({ restaurantId: user.restaurantId, actorId: user._id, action: 'auth.google_link', entity: 'user', entityId: user._id, ip });
    }
    return startSession(await User.findById(user._id));
  });
}

// ---- self-registration -----------------------------------------------------------------------

const asciiSlug = (name) =>
  name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

const randomSuffix = () => crypto.randomBytes(3).toString('hex'); // 6 hex chars

async function freeSlug(name) {
  const base = asciiSlug(name);
  const stem = base.length >= 3 ? base : 'resto';
  if (base.length >= 3 && !(await Restaurant.exists({ slug: base }))) return base;
  for (let i = 0; i < 5; i += 1) {
    const slug = `${stem.slice(0, 33)}-${randomSuffix()}`;
    if (!(await Restaurant.exists({ slug }))) return slug;
  }
  throw conflict('Could not make a restaurant code, try again', 'DUPLICATE');
}

const isDuplicateKey = (err) => err?.code === 11000 || err?.cause?.code === 11000;

/** Open a restaurant and its owner from a verified Google account. Empty menu, free plan, no password. */
export function googleRegister({ idToken, captchaToken, restaurantName, restaurantSlug }, ip) {
  return runUnscoped(async () => {
    await verifyCaptcha(captchaToken, ip);
    const google = await verifyGoogleIdToken(idToken);
    if (await User.exists({ $or: [{ googleSub: google.uid }, { email: google.email }] })) {
      throw conflict('This Google account already has an account, sign in instead', 'ALREADY_REGISTERED');
    }
    if (restaurantSlug && (await Restaurant.exists({ slug: restaurantSlug }))) throw conflict('This restaurant code is already taken', 'DUPLICATE');
    const slug = restaurantSlug ?? (await freeSlug(restaurantName));

    let owner;
    try {
      await mongoose.connection.transaction(async (session) => {
        const [restaurant] = await Restaurant.create([{ name: restaurantName, slug, plan: 'free', createdVia: 'self' }], { session });
        [owner] = await User.create(
          [
            {
              restaurantId: restaurant._id,
              name: google.name || restaurantName,
              email: google.email,
              role: 'owner',
              googleSub: google.uid,
              avatarUrl: google.picture,
              lastLoginAt: new Date(),
            },
          ],
          { session },
        );
        await AuditLog.create(
          [{ restaurantId: restaurant._id, actorId: owner._id, action: 'restaurant.self_register', entity: 'restaurant', entityId: restaurant._id, after: { name: restaurant.name, slug: restaurant.slug }, ip }],
          { session },
        );
      });
    } catch (err) {
      if (isDuplicateKey(err)) throw conflict('This restaurant code or Google account is already registered', 'DUPLICATE');
      throw err;
    }
    return startSession(await User.findById(owner._id));
  });
}
