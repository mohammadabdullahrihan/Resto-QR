import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { setFetchForTests } from '../src/modules/auth/google.service.js';
import { startDb, stopDb, clearDb, makeRestaurant, makeSuperadmin, SUPER_EMAIL } from './helpers.js';
import { User } from '../src/models/User.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
const PROJECT = 'restoqr-test';
const PHOTO = 'https://lh3.googleusercontent.com/a/photo=s96-c';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });

/** A Firebase ID token as Google would sign it, with any part changed per test. */
function idToken({ sub = 'uid-sara', ...claims } = {}, { key = privateKey, kid = 'k1', aud = PROJECT, iss = `https://securetoken.google.com/${PROJECT}`, expiresIn = '1h' } = {}) {
  return jwt.sign(
    { email: 'sara@example.com', email_verified: true, name: 'Sara Rahman', picture: PHOTO, firebase: { sign_in_provider: 'google.com' }, auth_time: Math.floor(Date.now() / 1000) - 5, ...claims },
    key,
    { algorithm: 'RS256', keyid: kid, audience: aud, issuer: iss, subject: sub, expiresIn },
  );
}

let captcha; // what the fake Cloudflare answers
let lookup; // what Firebase's account lookup answers: 'link-only', 'has-password', 'other-account', 'denied' or 'down'
function fakeNetwork(url, init) {
  if (String(url).includes('securetoken')) {
    return Promise.resolve({ ok: true, headers: new Headers({ 'cache-control': 'public, max-age=3600' }), json: async () => ({ k1: publicPem }) });
  }
  if (String(url).includes('accounts:lookup')) {
    if (lookup === 'down') return Promise.reject(new Error('network'));
    if (lookup === 'denied') return Promise.resolve({ ok: false, json: async () => ({}) });
    const user = { localId: lookup === 'other-account' ? 'someone-else' : 'uid-sara', email: 'sara@example.com', emailVerified: true };
    if (lookup === 'has-password') Object.assign(user, { passwordHash: 'x', passwordUpdatedAt: 1 });
    return Promise.resolve({ ok: true, json: async () => ({ users: [user] }) });
  }
  if (String(url).includes('siteverify')) {
    if (captcha === 'down') return Promise.reject(new Error('network'));
    return Promise.resolve({ ok: true, json: async () => ({ success: captcha === 'pass', _seen: String(init.body) }) });
  }
  return Promise.reject(new Error(`unexpected ${url}`));
}

const configure = (on) => {
  env.FIREBASE_PROJECT_ID = on ? PROJECT : undefined;
  env.FIREBASE_API_KEY = on ? 'AIzaFakeKeyForTests' : undefined;
  env.FIREBASE_AUTH_DOMAIN = on ? `${PROJECT}.firebaseapp.com` : undefined;
  env.FIREBASE_APP_ID = on ? '1:123:web:abc' : undefined;
};
const turnstile = (on) => {
  env.TURNSTILE_SITE_KEY = on ? 'site-key' : undefined;
  env.TURNSTILE_SECRET_KEY = on ? 'secret-key' : undefined;
};

const post = (path, body) => request(app).post(`/api/v1/auth/google${path}`).send(body);
const register = (token, extra = {}) => post('/register', { idToken: token, restaurantName: 'Sara Kitchen', ...extra });

beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
  await clearDb();
  configure(true);
  turnstile(false);
  captcha = 'pass';
  lookup = 'link-only';
  setFetchForTests(fakeNetwork);
});
afterEach(() => {
  configure(false);
  turnstile(false);
  setFetchForTests(null);
});

describe('GET /auth/google/config', () => {
  test('is off until Firebase is configured', async () => {
    configure(false);
    const res = await request(app).get('/api/v1/auth/google/config');
    expect(res.body).toEqual({ enabled: false, firebase: null, emailLink: false, turnstileSiteKey: null });
  });

  test('hands out the public web values and the Turnstile site key, never a secret', async () => {
    turnstile(true);
    const res = await request(app).get('/api/v1/auth/google/config');
    expect(res.body).toEqual({
      enabled: true,
      firebase: { apiKey: 'AIzaFakeKeyForTests', authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT, appId: '1:123:web:abc' },
      emailLink: true,
      turnstileSiteKey: 'site-key',
    });
    expect(JSON.stringify(res.body)).not.toMatch(/secret/i);
  });
});

describe('POST /auth/google/register', () => {
  test('opens a restaurant and its owner from a verified Google account, with a session', async () => {
    const res = await register(idToken());
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ name: 'Sara Rahman', email: 'sara@example.com', role: 'owner', avatarUrl: PHOTO, mustChangePassword: false });
    expect(res.headers['set-cookie']?.find((c) => c.startsWith('rq_refresh='))).toMatch(/HttpOnly/i);
    expect(JSON.stringify(res.body)).not.toMatch(/googleSub|uid-sara|passwordHash|pinHash/);

    const restaurant = await runUnscoped(() => Restaurant.findOne({ name: 'Sara Kitchen' }));
    expect(restaurant).toMatchObject({ slug: 'sara-kitchen', createdVia: 'self', plan: 'free', subscriptionStatus: 'active' });
    const owner = await runUnscoped(() => User.findOne({ email: 'sara@example.com' }).select('+passwordHash +googleSub'));
    expect(owner.passwordHash).toBeUndefined(); // no password exists, ever
    expect(owner.googleSub).toBe('uid-sara');
    expect(String(owner.restaurantId)).toBe(String(restaurant._id));
    const audit = await runUnscoped(() => AuditLog.findOne({ action: 'restaurant.self_register' }));
    expect(String(audit.restaurantId)).toBe(String(restaurant._id));
  });

  test('the new owner can use the session and a Bangla name still gets a usable code', async () => {
    const res = await register(idToken(), { restaurantName: 'পদ্মাপাড় রেস্টুরেন্ট' });
    expect(res.status).toBe(201);
    const restaurant = await runUnscoped(() => Restaurant.findOne({ name: 'পদ্মাপাড় রেস্টুরেন্ট' }));
    expect(restaurant.slug).toMatch(/^resto-[0-9a-f]{6}$/);
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('owner');
  });

  test('a taken name gets a suffixed code; a taken explicit code is refused', async () => {
    await register(idToken());
    const second = await register(idToken({ email: 'tariq@example.com', sub: 'uid-tariq' }));
    expect(second.status).toBe(201);
    const slugs = (await runUnscoped(() => Restaurant.find({ name: 'Sara Kitchen' }))).map((r) => r.slug).sort();
    expect(slugs[0]).toBe('sara-kitchen');
    expect(slugs[1]).toMatch(/^sara-kitchen-[0-9a-f]{6}$/);

    const taken = await register(idToken({ email: 'x@example.com', sub: 'uid-x' }), { restaurantSlug: 'sara-kitchen' });
    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe('DUPLICATE');
  });

  test('a Google account that already has an account is told to sign in', async () => {
    await register(idToken());
    const again = await register(idToken(), { restaurantName: 'Another' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_REGISTERED');
    expect(await runUnscoped(() => Restaurant.countDocuments())).toBe(1);
  });

  test('an email that already belongs to a password account cannot open a second restaurant', async () => {
    await makeRestaurant('alpha');
    const res = await register(idToken({ email: 'owner@alpha.test', sub: 'uid-owner' }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_REGISTERED');
  });

  test('validates the restaurant name and code', async () => {
    const short = await register(idToken(), { restaurantName: 'A' });
    expect(short.status).toBe(400);
    const badCode = await register(idToken(), { restaurantSlug: 'Bad Code!' });
    expect(badCode.status).toBe(400);
    expect((await register(idToken(), { restaurantSlug: '' })).status).toBe(201); // an empty code means "make one"
  });

  test('is closed when Google sign-in is not set up', async () => {
    configure(false);
    const res = await register(idToken());
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('GOOGLE_DISABLED');
  });
});

describe('POST /auth/google (sign in)', () => {
  test('signs in a registered owner and refreshes the photo', async () => {
    await register(idToken());
    const res = await post('', { idToken: idToken({ picture: 'https://lh3.googleusercontent.com/a/new=s96-c' }) });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'sara@example.com', role: 'owner', avatarUrl: 'https://lh3.googleusercontent.com/a/new=s96-c' });
  });

  test('an unknown Google address is not an account', async () => {
    const res = await post('', { idToken: idToken({ email: 'nobody@example.com', sub: 'uid-nobody' }) });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('GOOGLE_NOT_REGISTERED');
  });

  test('an existing password account links on the first Google sign-in, then only that Google account works', async () => {
    await makeRestaurant('alpha');
    const first = await post('', { idToken: idToken({ email: 'owner@alpha.test', sub: 'uid-owner' }) });
    expect(first.status).toBe(200);
    expect(first.body.user.role).toBe('owner');
    const linked = await runUnscoped(() => User.findOne({ email: 'owner@alpha.test' }).select('+googleSub +passwordHash'));
    expect(linked.googleSub).toBe('uid-owner');
    expect(linked.passwordHash).toBeTruthy(); // the password still works
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'auth.google_link' }))).toBe(1);

    const thief = await post('', { idToken: idToken({ email: 'owner@alpha.test', sub: 'uid-someone-else' }) });
    expect(thief.status).toBe(401);
    expect(thief.body.error.code).toBe('GOOGLE_TOKEN_INVALID');
  });

  test('an unchanged temporary password is void once Google proves the address', async () => {
    const { owner } = await makeRestaurant('alpha');
    await runUnscoped(() => User.updateOne({ _id: owner._id }, { mustChangePassword: true }));
    const res = await post('', { idToken: idToken({ email: 'owner@alpha.test', sub: 'uid-owner' }) });
    expect(res.status).toBe(200);
    expect(res.body.user.mustChangePassword).toBe(false);
    const after = await runUnscoped(() => User.findById(owner._id).select('+passwordHash'));
    expect(after.passwordHash).toBeUndefined();
    const pw = await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'correct-horse-battery' });
    expect(pw.status).toBe(401);
  });

  test('a superadmin cannot use Google sign-in', async () => {
    await makeSuperadmin();
    const res = await post('', { idToken: idToken({ email: SUPER_EMAIL, sub: 'uid-root' }) });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('GOOGLE_NOT_REGISTERED');
  });

  test('a deactivated user and a suspended restaurant are refused', async () => {
    const { owner } = await makeRestaurant('alpha');
    await runUnscoped(() => User.updateOne({ _id: owner._id }, { isActive: false }));
    const off = await post('', { idToken: idToken({ email: 'owner@alpha.test', sub: 'uid-owner' }) });
    expect(off.status).toBe(401);

    await makeRestaurant('beta', { suspended: true });
    const suspended = await post('', { idToken: idToken({ email: 'owner@beta.test', sub: 'uid-beta' }) });
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});

describe('the Firebase token is checked, not trusted', () => {
  const rejected = async (token) => {
    const res = await post('', { idToken: token });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('GOOGLE_TOKEN_INVALID');
  };

  test('wrong project, wrong issuer, expired, unknown key, forged signature', async () => {
    await register(idToken());
    await rejected(idToken({}, { aud: 'someone-elses-project' }));
    await rejected(idToken({}, { iss: 'https://securetoken.google.com/someone-elses-project' }));
    await rejected(idToken({}, { expiresIn: '-10s' }));
    await rejected(idToken({}, { kid: 'unknown-key' }));
    await rejected(idToken({}, { key: other.privateKey })); // right key id, signed by somebody else
  });

  test('not a Google or email-link sign-in, or an email that is not verified', async () => {
    await register(idToken());
    await rejected(idToken({ firebase: { sign_in_provider: 'phone' } }));
    await rejected(idToken({ email_verified: false }));
    await rejected(idToken({ email: undefined }));
  });

  test('an unsigned token and a token of our own are refused', async () => {
    await rejected(jwt.sign({ sub: 'uid-sara', email: 'sara@example.com', email_verified: true }, 'x'.repeat(40), { algorithm: 'HS256' }).padEnd(120, 'a'));
    const ours = jwt.sign({ role: 'owner' }, env.JWT_ACCESS_SECRET, { subject: 'u1', keyid: 'k1' }).padEnd(120, 'a');
    await rejected(ours);
  });

  test('a token with the wrong shape never reaches the check', async () => {
    const res = await post('', { idToken: 'short' });
    expect(res.status).toBe(400);
  });
});

describe('Cloudflare Turnstile', () => {
  test('when configured, a missing or failed check stops sign-in and registration', async () => {
    turnstile(true);
    const none = await register(idToken());
    expect(none.status).toBe(400);
    expect(none.body.error.code).toBe('CAPTCHA_FAILED');

    captcha = 'fail';
    const failed = await register(idToken(), { captchaToken: 'bad' });
    expect(failed.status).toBe(400);
    expect(failed.body.error.code).toBe('CAPTCHA_FAILED');
    expect(await runUnscoped(() => Restaurant.countDocuments())).toBe(0);

    captcha = 'pass';
    const ok = await register(idToken(), { captchaToken: 'good' });
    expect(ok.status).toBe(201);
    const login = await post('', { idToken: idToken() });
    expect(login.body.error.code).toBe('CAPTCHA_FAILED');
    expect((await post('', { idToken: idToken(), captchaToken: 'good' })).status).toBe(200);
  });

  test('if Cloudflare cannot be reached the request fails closed', async () => {
    turnstile(true);
    captcha = 'down';
    const res = await register(idToken(), { captchaToken: 'good' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('CAPTCHA_UNAVAILABLE');
  });
});

describe('email-link sign-in (Firebase provider "password" with no password ever set)', () => {
  const link = (claims = {}) => idToken({ sub: 'uid-link', firebase: { sign_in_provider: 'password' }, picture: undefined, name: undefined, ...claims });
  const lookupFor = (mode) => {
    lookup = mode;
  };

  test('opens a restaurant and signs in again, with no password and no photo', async () => {
    lookupFor('link-only');
    const res = await post('/register', { idToken: link({ sub: 'uid-sara' }), restaurantName: 'Link Kitchen' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('owner');
    expect(res.body.user.avatarUrl).toBeNull();
    const again = await post('', { idToken: link({ sub: 'uid-sara' }) });
    expect(again.status).toBe(200);
  });

  test('is refused when the Firebase account has a password (the pre-created account trick)', async () => {
    lookupFor('has-password');
    const res = await post('/register', { idToken: link({ sub: 'uid-sara' }), restaurantName: 'Link Kitchen' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('GOOGLE_TOKEN_INVALID');
    expect(await runUnscoped(() => User.countDocuments({}))).toBe(0);
  });

  test('is refused when the lookup names another account, or Firebase denies the token', async () => {
    lookupFor('other-account');
    expect((await post('/register', { idToken: link({ sub: 'uid-sara' }), restaurantName: 'Link Kitchen' })).status).toBe(401);
    lookupFor('denied');
    expect((await post('/register', { idToken: link({ sub: 'uid-sara' }), restaurantName: 'Link Kitchen' })).status).toBe(401);
  });

  test('if Firebase cannot be reached the request fails closed', async () => {
    lookupFor('down');
    const res = await post('/register', { idToken: link({ sub: 'uid-sara' }), restaurantName: 'Link Kitchen' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('GOOGLE_DISABLED');
  });

  test('a Google token never needs the lookup', async () => {
    lookupFor('down');
    expect((await register(idToken())).status).toBe(201);
  });
});
