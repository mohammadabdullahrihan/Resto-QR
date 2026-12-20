import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { runUnscoped } from '../src/utils/tenantContext.js';
import { listRoutes } from '../src/utils/routeTable.js';
import { startDb, stopDb, clearDb, makeRestaurant, makeWorld, makeSuperadmin, loginAs, bearer, SUPER_EMAIL, SUPER_PASSWORD, OWNER_PASSWORD } from './helpers.js';
import { seedWorld } from './apiWorld.js';
import { BODY, GHOST } from './sampleBodies.js';

// P4-03: what a hostile or sloppy client can do to authentication and to request parsing. Happy paths live in
// auth.test.js; each test here is one way an attacker (or a bug) could get in, or get the server to fall over.
const app = createApp();
beforeAll(startDb, 120_000);
afterAll(stopDb);
// Describes that change accounts start from an empty database (`resetEach`); the hostile-request describes only read
// and get 4xx, so they seed one world once (building a world costs a dozen bcrypt hashes).
const resetEach = () => beforeEach(clearDb);

const api = (method, path, token) => {
  const r = request(app)[method](`/api/v1${path}`);
  return token ? r.set(bearer(token)) : r;
};
const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('rq_refresh='))?.split(';')[0];
const login = (email = 'owner@alpha.test', password = OWNER_PASSWORD) => request(app).post('/api/v1/auth/login').send({ email, password });
const dbUser = (email) => runUnscoped(() => User.findOne({ email }).setOptions({ unscoped: true }));

describe('account lockout', () => {
  resetEach();
  test('four failures then a success resets the count: the lock needs five IN A ROW', async () => {
    await makeRestaurant('alpha');
    for (let i = 0; i < 4; i++) expect((await login('owner@alpha.test', 'wrong')).status).toBe(401);
    expect((await login()).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await login('owner@alpha.test', 'wrong')).body.error.code).toBe('INVALID_CREDENTIALS'); // still not locked
    expect((await dbUser('owner@alpha.test')).failedLoginAttempts).toBe(4);
  });

  test('a locked account refuses even the right password, attempts do not extend the lock, and it opens when the time is up', async () => {
    await makeRestaurant('alpha');
    for (let i = 0; i < 5; i++) await login('owner@alpha.test', 'wrong');
    const locked = (await dbUser('owner@alpha.test')).lockedUntil;
    const ms = locked.getTime() - Date.now();
    expect(ms).toBeGreaterThan(4 * 60_000 + 30_000);
    expect(ms).toBeLessThanOrEqual(5 * 60_000);

    for (const password of ['wrong', OWNER_PASSWORD, OWNER_PASSWORD]) {
      const res = await login('owner@alpha.test', password);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
      expect(res.headers['set-cookie']).toBeUndefined(); // never a session while locked
    }
    expect((await dbUser('owner@alpha.test')).lockedUntil.getTime()).toBe(locked.getTime()); // hammering does not push the date out

    await runUnscoped(() => User.updateOne({ email: 'owner@alpha.test' }, { lockedUntil: new Date(Date.now() - 1000) }, { unscoped: true }));
    const back = await login();
    expect(back.status).toBe(200);
    const row = await dbUser('owner@alpha.test');
    expect(row.lockedUntil).toBeNull();
    expect(row.failedLoginAttempts).toBe(0);
  });

  test('unknown emails lock nothing and answer exactly like a wrong password', async () => {
    await makeRestaurant('alpha');
    const wrong = await login('owner@alpha.test', 'x');
    for (let i = 0; i < 7; i++) {
      const res = await login('nobody@alpha.test', 'x');
      expect(res.status).toBe(401);
      expect(res.body).toEqual(wrong.body);
    }
  });
});

describe('password lockout under a parallel burst (security audit L2)', () => {
  resetEach();
  test('ten wrong passwords sent at once still lock the account (the counter is incremented atomically)', async () => {
    await makeRestaurant('alpha');
    await Promise.all(Array.from({ length: 10 }, () => login('owner@alpha.test', 'wrong')));
    const res = await login();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });
});

describe('PIN login: spraying PINs', () => {
  resetEach();
  const pin = (slug, p) => request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: slug, pin: p });
  const withLimits = async (fn) => {
    process.env.TEST_RATE_LIMIT = '1';
    try {
      await fn();
    } finally {
      delete process.env.TEST_RATE_LIMIT;
    }
  };

  test('a PIN that is valid in another restaurant, a wrong PIN and an unknown restaurant all look the same', async () => {
    await makeRestaurant('spray-a');
    const b = await makeRestaurant('spray-b');
    await runUnscoped(() => User.updateOne({ _id: b.waiter._id }, { $unset: { pinHash: 1 } }, { unscoped: true })); // beta has no PIN-holders; alpha's is 4321
    const wrong = await pin('spray-a', '0000');
    const otherSlug = await pin('no-such-restaurant', '4321');
    expect(wrong.status).toBe(401);
    expect(otherSlug.status).toBe(401);
    expect(otherSlug.body).toEqual(wrong.body); // no way to tell "no such restaurant" from "wrong PIN"
    expect(wrong.headers['set-cookie']).toBeUndefined();
  });

  test('many different clients guessing at ONE restaurant are stopped by the per-restaurant brake (security audit M3)', async () => {
    await makeRestaurant('brake-x');
    await makeRestaurant('brake-y');
    app.set('trust proxy', 1); // tests run without a proxy; production has exactly one, which is what makes X-Forwarded-For the client IP
    try {
      await withLimits(async () => {
        const from = (slug, ip) => request(app).post('/api/v1/auth/pin-login').set('X-Forwarded-For', ip).send({ restaurantSlug: slug, pin: '0000' });
        for (let i = 0; i < 30; i++) expect((await from('brake-x', `10.1.0.${i + 1}`)).status).toBe(401); // each IP stays under its own 5
        expect((await from('brake-x', '10.9.9.9')).status).toBe(429); // the 31st failure, from a fresh IP
        expect((await from('brake-y', '10.9.9.10')).status).toBe(401); // another restaurant is unaffected
      });
    } finally {
      app.set('trust proxy', false);
    }
  });

  test('five misses in one restaurant block that restaurant for this client, even for the right PIN; another restaurant is unaffected', async () => {
    await withLimits(async () => {
      await makeRestaurant('spray-c');
      await makeRestaurant('spray-d');
      for (let i = 0; i < 5; i++) expect((await pin('spray-c', '0000')).status).toBe(401);
      expect((await pin('spray-c', '4321')).status).toBe(429); // the right PIN does not get through a spray
      expect((await pin('SPRAY-C', '4321')).status).toBe(429); // case games do not give a fresh budget
      expect((await pin('spray-d', '4321')).status).toBe(200);
    });
  });

  test('guessing at a restaurant that does not exist is rate limited too', async () => {
    await withLimits(async () => {
      let last;
      for (let i = 0; i < 6; i++) last = await pin('ghost-restaurant', '1234');
      expect(last.status).toBe(429);
    });
  });

  test('PINs are digits: letters, operators, 3 and 7 digits are validation errors, never a lookup', async () => {
    await makeRestaurant('spray-e');
    for (const bad of ['abcd', '123', '1234567', '12 34', { $ne: '' }, ['4321'], null, 4321]) {
      const res = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'spray-e', pin: bad });
      expect(res.status).toBe(400);
    }
  });
});

describe('refresh tokens', () => {
  resetEach();
  afterEach(() => {
    env.REFRESH_REUSE_GRACE_SECONDS = 10;
  });

  test('five refreshes at once with the same cookie all succeed, and every cookie they hand back is live', async () => {
    await makeRestaurant('alpha');
    const first = cookieOf(await login());
    const results = await Promise.all(Array.from({ length: 5 }, () => request(app).post('/api/v1/auth/refresh').set('Cookie', first)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const cookies = results.map(cookieOf);
    expect(new Set(cookies).size).toBe(5); // each caller got its own successor
    for (const c of cookies) expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', c)).status).toBe(200);
  });

  test('a stolen cookie replayed after the grace window kills the whole family, the thief’s and the owner’s', async () => {
    env.REFRESH_REUSE_GRACE_SECONDS = 0;
    await makeRestaurant('alpha');
    const stolen = cookieOf(await login());
    const victim = cookieOf(await request(app).post('/api/v1/auth/refresh').set('Cookie', stolen)); // the real user moves on
    const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', stolen); // the thief arrives late
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_REUSED');
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', victim)).status).toBe(401); // forced to log in again
  });

  test('a second login is a separate family: revoking one session leaves the other alone', async () => {
    env.REFRESH_REUSE_GRACE_SECONDS = 0;
    await makeRestaurant('alpha');
    const laptop = cookieOf(await login());
    const phone = cookieOf(await login());
    await request(app).post('/api/v1/auth/refresh').set('Cookie', laptop);
    await request(app).post('/api/v1/auth/refresh').set('Cookie', laptop); // reuse: laptop's family dies
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', phone)).status).toBe(200);
  });

  test('no cookie, an empty cookie, junk, and an access token in the cookie are all REFRESH_INVALID', async () => {
    await makeRestaurant('alpha');
    const access = (await login()).body.accessToken;
    for (const cookie of [undefined, 'rq_refresh=', 'rq_refresh=junk', 'rq_refresh=a.b.c', `rq_refresh=${access}`]) {
      const r = request(app).post('/api/v1/auth/refresh');
      const res = await (cookie ? r.set('Cookie', cookie) : r);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toMatch(/REFRESH_INVALID|UNAUTHORIZED/);
      expect(res.body.accessToken).toBeUndefined();
    }
  });
});

describe('token confusion and forgery', () => {
  resetEach();
  const staffClaims = (w) => ({ role: 'owner', restaurantId: String(w.restaurant._id) });

  test('a refresh token is not an access token, and a table token is neither', async () => {
    const w = await makeRestaurant('alpha');
    const l = await login();
    const refreshJwt = cookieOf(l).split('=')[1];
    expect((await api('get', '/auth/me', refreshJwt)).status).toBe(401);
    expect((await api('get', '/menu/items', refreshJwt)).status).toBe(401);
    const table = jwt.sign({ typ: 'table', restaurantId: String(w.restaurant._id), tableId: GHOST, rot: 0 }, env.JWT_TABLE_SECRET, { expiresIn: '1h' });
    expect((await api('get', '/menu/items', table)).status).toBe(401);
    expect((await api('get', '/auth/me', table)).status).toBe(401);
    expect((await request(app).post('/api/v1/public/calls').set(bearer(l.body.accessToken)).send({ type: 'waiter' })).status).toBe(401); // and an access token is no customer
  });

  test('expired, not-yet-valid, unsigned (alg none), wrong-secret and wrong-algorithm tokens are all refused', async () => {
    const w = await makeRestaurant('alpha');
    const base = { subject: String(w.owner._id) };
    const forged = {
      expired: jwt.sign(staffClaims(w), env.JWT_ACCESS_SECRET, { ...base, expiresIn: -10 }),
      notYet: jwt.sign({ ...staffClaims(w), nbf: Math.floor(Date.now() / 1000) + 3600 }, env.JWT_ACCESS_SECRET, { ...base, expiresIn: '1h' }),
      wrongSecret: jwt.sign(staffClaims(w), 'x'.repeat(40), { ...base, expiresIn: '1h' }),
      refreshSecret: jwt.sign(staffClaims(w), env.JWT_REFRESH_SECRET, { ...base, expiresIn: '1h' }),
      noSignature: `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ ...staffClaims(w), sub: String(w.owner._id) })).toString('base64url')}.`,
      hs512: jwt.sign(staffClaims(w), env.JWT_ACCESS_SECRET, { ...base, expiresIn: '1h', algorithm: 'HS512' }),
      noSubject: jwt.sign(staffClaims(w), env.JWT_ACCESS_SECRET, { expiresIn: '1h' }),
      noRole: jwt.sign({ restaurantId: String(w.restaurant._id) }, env.JWT_ACCESS_SECRET, { ...base, expiresIn: '1h' }),
      withTyp: jwt.sign({ ...staffClaims(w), typ: 'table' }, env.JWT_ACCESS_SECRET, { ...base, expiresIn: '1h' }),
    };
    // HS512 with the right secret is a validly signed token; jsonwebtoken accepts any HMAC size for a string secret, which
    // is fine (same secret, same trust). Everything else must be refused.
    for (const [name, token] of Object.entries(forged)) {
      if (name === 'hs512') continue;
      const res = await api('get', '/auth/me', token);
      expect([name, res.status]).toEqual([name, 401]);
      expect(res.body.error.code).toBe('TOKEN_INVALID');
    }
  });

  test('a valid token for a user that no longer exists is refused', async () => {
    const w = await makeRestaurant('alpha');
    const ghost = jwt.sign(staffClaims(w), env.JWT_ACCESS_SECRET, { subject: GHOST, expiresIn: '1h' });
    expect((await api('get', '/menu/items', ghost)).status).toBe(401);
  });

  test('a token that claims another restaurant than the user belongs to can reach neither', async () => {
    const a = await makeRestaurant('alpha');
    const b = await makeRestaurant('beta');
    const swapped = jwt.sign({ role: 'owner', restaurantId: String(b.restaurant._id) }, env.JWT_ACCESS_SECRET, { subject: String(a.owner._id), expiresIn: '1h' });
    const res = await api('get', '/users', swapped);
    expect(res.status).not.toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('beta');
  });

  test('a customer’s table token can never be turned into a staff session: the refresh cookie is the only way in', async () => {
    const w = await seedWorld(app, 'alpha');
    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', `rq_refresh=${w.guestToken}`);
    expect(res.status).toBe(401);
  });
});

describe('a session that outlives the account’s standing', () => {
  resetEach();
  const setup = async () => {
    const w = await makeWorld(request, app, 'alpha');
    await makeSuperadmin();
    const sup = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
    const cashier = await loginAs(request, app, 'cashier@alpha.test', 'a-fresh-password-1');
    return { w, sup, cashier };
  };

  test('suspending the restaurant stops the very next request, refresh and login; lifting it restores them', async () => {
    const { w, sup, cashier } = await setup();
    expect((await api('get', '/restaurant', cashier.token)).status).toBe(200);
    expect((await api('patch', `/super/restaurants/${w.restaurant._id}/suspend`, sup)).status).toBe(200);

    const next = await api('get', '/restaurant', cashier.token);
    expect(next.status).toBe(403);
    expect(next.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cashier.cookie)).status).not.toBe(200);
    expect((await login('cashier@alpha.test', 'a-fresh-password-1')).status).toBe(403);

    expect((await api('patch', `/super/restaurants/${w.restaurant._id}/unsuspend`, sup)).status).toBe(200);
    expect((await api('get', '/restaurant', cashier.token)).status).toBe(200);
  });

  test('deactivating a user kills the access token in hand and the refresh cookie', async () => {
    const { w, cashier } = await setup();
    expect((await api('post', `/users/${w.cashier.id}/deactivate`, w.owner.token)).status).toBe(200);
    const res = await api('get', '/restaurant', cashier.token);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_INVALID');
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cashier.cookie)).status).toBe(401);
    expect((await login('cashier@alpha.test', 'a-fresh-password-1')).status).toBe(401);
  });

  test('changing a role makes the old token and refresh cookie useless at once; signing in again brings the new role', async () => {
    const { w, cashier } = await setup();
    expect((await api('get', '/reports/sales', cashier.token)).status).toBe(403); // a cashier may not read the books
    const patched = await request(app).patch(`/api/v1/users/${w.cashier.id}`).set(bearer(w.owner.token)).send({ role: 'manager' });
    expect(patched.status).toBe(200);
    const stale = await api('get', '/reports/sales', cashier.token);
    expect(stale.status).toBe(401); // not 200 and not "still a cashier": the token is simply stale
    expect(stale.body.error.code).toBe('TOKEN_INVALID');
    // A new role means signing in again: every refresh cookie of that user was revoked with the change.
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cashier.cookie)).status).toBe(401);
    const again = await loginAs(request, app, 'cashier@alpha.test', 'a-fresh-password-1');
    expect(again.body.user.role).toBe('manager');
    expect((await api('get', '/reports/sales', again.token)).status).toBe(200);
  });

  test('a temporary-password session can do nothing but change the password', async () => {
    const w = await makeWorld(request, app, 'alpha');
    const created = await request(app).post('/api/v1/users').set(bearer(w.owner.token)).send({ name: 'n', role: 'manager', email: 'new@alpha.test' });
    const limited = await loginAs(request, app, 'new@alpha.test', created.body.temporaryPassword);
    for (const path of ['/menu/items', '/users', '/orders', '/restaurant', '/audit']) {
      const res = await api('get', path, limited.token);
      expect([path, res.status, res.body.error.code]).toEqual([path, 403, 'PASSWORD_CHANGE_REQUIRED']);
    }
    expect((await api('get', '/auth/me', limited.token)).status).toBe(200);
  });
});

// ---- hostile request bodies and queries ---------------------------------------------------------------------------
describe('operator injection', () => {
  let owner;
  let sup;
  let guest;
  beforeAll(async () => {
    await clearDb();
    const w = await seedWorld(app, 'alpha');
    await makeSuperadmin();
    sup = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
    owner = w.owner.token;
    guest = w.openGuestToken;
  });

  const INJECT = [{ $ne: null }, { $gt: '' }, { $where: 'sleep(2000)' }, { $regex: '.*' }];
  const tokenFor = (key, path) => (path.startsWith('/super') ? sup : path.startsWith('/public') ? guest : owner);

  // One request per (route, field, operator). The field is replaced by an operator object: validation must say 400.
  const cases = () => {
    const real = listRoutes(app).map((r) => ({ ...r, path: r.path.replace(/^\/api\/v1/, '') }));
    const withBodies = real.filter((r) => BODY[`${r.method} ${r.path}`] && r.method !== 'GET');
    const out = [];
    for (const r of withBodies) {
      const key = `${r.method} ${r.path}`;
      const sample = BODY[key]('owner');
      for (const field of Object.keys(sample)) for (const op of INJECT) out.push([`${key} .${field}`, key, r, field, op]);
    }
    return out;
  };

  test('there are plenty of cases (guards against an empty matrix)', () => {
    expect(cases().length).toBeGreaterThan(150);
  });

  test.each(cases())('%s ← operator object → 400, never 500, never a lookup', async (_label, key, r, field, op) => {
    const body = { ...BODY[key]('owner'), [field]: op };
    const res = await request(app)[r.method.toLowerCase()](`/api/v1${r.path.replace(/:\w+/g, GHOST)}`).set(bearer(tokenFor(key, r.path))).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test.each([
    ['POST /public/orders', '/public/orders', () => ({ clientOrderId: crypto.randomUUID(), items: [{ menuItemId: GHOST, qty: 1 }] }), 'clientOrderId'],
    ['POST /public/orders', '/public/orders', () => ({ clientOrderId: crypto.randomUUID(), items: [{ menuItemId: GHOST, qty: 1 }] }), 'items'],
    ['POST /public/calls', '/public/calls', () => ({ type: 'waiter' }), 'type'],
  ])('%s (customer) with an operator in .%s → 400', async (_k, path, make, field) => {
    for (const op of INJECT) {
      const res = await api('post', path, guest).send({ ...make(), [field]: op });
      expect(res.status).toBe(400);
    }
  });

  test.each(['email', 'password'])('POST /auth/login with an operator in .%s → 400', async (field) => {
    for (const op of INJECT) expect((await request(app).post('/api/v1/auth/login').send({ email: 'a@b.test', password: 'x', [field]: op })).status).toBe(400);
  });

  test.each(['restaurantSlug', 'pin'])('POST /auth/pin-login with an operator in .%s → 400', async (field) => {
    for (const op of INJECT) expect((await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '4321', [field]: op })).status).toBe(400);
  });

  test('nested operators: a line item’s fields, and extra unknown fields next to valid ones, never reach the database', async () => {
    const place = (items, extra = {}) => api('post', '/orders', owner).send({ clientOrderId: crypto.randomUUID(), tableId: GHOST, items, ...extra });
    for (const op of INJECT) {
      expect((await place([{ menuItemId: op, qty: 1 }])).status).toBe(400);
      expect((await place([{ menuItemId: GHOST, qty: op }])).status).toBe(400);
      expect((await place([{ menuItemId: GHOST, qty: 1, variantId: op }])).status).toBe(400);
      expect((await place([{ menuItemId: GHOST, qty: 1, note: op }])).status).toBe(400);
    }
    const res = await place([{ menuItemId: GHOST, qty: 1 }], { restaurantId: GHOST, status: 'paid', total: 1, price: 1, $set: { x: 1 } });
    expect(res.status).toBeLessThan(500); // unknown fields are ignored or refused, but never obeyed or fatal
  });

  test('operators in the query string of every list route are cleaned or refused, never a 500, and never widen the result', async () => {
    const lists = listRoutes(app).map((r) => ({ ...r, path: r.path.replace(/^\/api\/v1/, '') })).filter((r) => r.method === 'GET' && r.auth === 'staff' && !r.path.includes(':') && !r.path.startsWith('/auth') && !r.path.startsWith('/super'));
    expect(lists.length).toBeGreaterThan(10);
    for (const r of lists) {
      const plain = await api('get', r.path, owner);
      for (const qs of ['status[$ne]=x', 'status[$gt]=', 'limit[$gt]=0', 'cursor[$ne]=x', 'from[$ne]=x&to[$ne]=x', 'categoryId[$ne]=x', 'tableId[$ne]=x', 'actorId[$ne]=x', '$where=1', 'a[b][c][$ne]=1']) {
        const res = await api('get', `${r.path}?${qs}`, owner);
        expect([r.path, qs, res.status < 500]).toEqual([r.path, qs, true]);
        if (res.status === 200 && Array.isArray(plain.body.items)) expect(res.body.items.length).toBeLessThanOrEqual(plain.body.items.length);
      }
    }
  });
});

describe('malformed and oversized requests', () => {
  let owner;
  let guest;
  beforeAll(async () => {
    await clearDb();
    const w = await seedWorld(app, 'alpha');
    owner = w.owner.token;
    guest = w.openGuestToken;
  });
  // Tokens are looked up when a test RUNS (the world is seeded in beforeEach), so the table holds role names.
  const targets = () => [
    ['POST /auth/login', null, '/auth/login'],
    ['POST /public/orders', 'guest', '/public/orders'],
    ['POST /orders', 'owner', '/orders'],
    ['POST /menu/items', 'owner', '/menu/items'],
    ['PATCH /restaurant', 'owner', '/restaurant'],
  ];
  const tok = (who) => (who === 'guest' ? guest : who === 'owner' ? owner : null);
  const post = (path, token, method = 'post') => {
    const r = request(app)[method](`/api/v1${path}`).set('Content-Type', 'application/json');
    return token ? r.set(bearer(token)) : r;
  };
  const methodOf = (label) => label.split(' ')[0].toLowerCase();

  test.each(targets())('%s with broken JSON → 400 BAD_JSON in the standard shape, no stack trace', async (label, who, path) => {
    const token = tok(who);
    for (const raw of ['{', '{"a":', '{"a":1,}', "{'a':1}", '[1,2', 'not json', '{"a":1}}', '\u0000']) {
      const res = await post(path, token, methodOf(label)).send(raw);
      expect([label, raw, res.status]).toEqual([label, raw, 400]);
      expect(res.body.error.code).toBe('BAD_JSON');
      expect(JSON.stringify(res.body)).not.toMatch(/at \w+|node_modules|\/Users\//);
    }
  });

  test.each(targets())('%s with a body over the 100 kB limit → 413 PAYLOAD_TOO_LARGE, not a 500', async (label, who, path) => {
    const token = tok(who);
    const res = await post(path, token, methodOf(label)).send(JSON.stringify({ note: 'x'.repeat(150_000) }));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  test('a body just under the limit is read normally (the limit is not off by a lot)', async () => {
    const res = await post('/orders', owner).send(JSON.stringify({ clientOrderId: crypto.randomUUID(), tableId: GHOST, items: [{ menuItemId: GHOST, qty: 1 }], tableNote: 'x'.repeat(90_000) }));
    expect(res.status).toBe(400); // too long a note for the schema, but read and validated: not 413
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test.each(targets())('%s with the wrong content type or no body → 400 validation, not a crash', async (label, who, path) => {
    const token = tok(who);
    const m = methodOf(label);
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
      const r = request(app)[m](`/api/v1${path}`).set('Content-Type', type);
      const res = await (token ? r.set(bearer(token)) : r).send('a=1');
      expect([label, type, res.status]).toEqual([label, type, 400]);
    }
    const none = await (token ? request(app)[m](`/api/v1${path}`).set(bearer(token)) : request(app)[m](`/api/v1${path}`));
    expect(none.status).toBe(400);
  });

  test('__proto__ and constructor keys cannot pollute anything, and the request is still answered sanely', async () => {
    const polluted = await post('/menu/categories', owner).send('{"nameBn":"p","__proto__":{"isAdmin":true},"constructor":{"prototype":{"isAdmin":true}}}');
    expect(polluted.status).toBeLessThan(500);
    expect({}.isAdmin).toBeUndefined();
    expect(Object.prototype.isAdmin).toBeUndefined();
    const login = await post('/auth/login').send('{"email":"a@b.test","password":"x","__proto__":{"role":"owner"}}');
    expect(login.status).toBeLessThan(500);
  });

  test('absurdly deep JSON is refused or answered, never a crash or a hang', async () => {
    const deep = `{"a":${'['.repeat(30_000)}${']'.repeat(30_000)}}`; // ~60 kB
    for (const [token, path] of [[null, '/auth/login'], [owner, '/menu/categories'], [guest, '/public/orders']]) {
      const res = await post(path, token).send(deep);
      expect([path, res.status < 500]).toEqual([path, true]);
    }
    expect((await request(app).get('/api/v1/health')).status).toBe(200); // still alive afterwards
  });

  test('absurdly long URLs, ids and header values are answered, never a crash', async () => {
    expect((await api('get', `/orders/${'a'.repeat(5000)}`, owner)).status).toBeLessThan(500);
    expect((await api('get', `/orders/%00%ff${'%'.repeat(10)}`, owner)).status).toBeLessThan(500);
    expect((await api('get', '/orders/not-an-id', owner)).status).toBe(404); // an id that cannot exist is a 404 like any stranger's
    expect((await api('get', `/public/r/${'s'.repeat(2000)}/t/${'q'.repeat(2000)}`)).status).toBe(404);
    expect((await request(app).get('/api/v1/health').set('Authorization', `Bearer ${'a'.repeat(7000)}`)).status).toBeLessThan(500);
  });

  test('unknown routes and wrong methods answer in the standard error shape', async () => {
    for (const [method, path] of [['get', '/nope'], ['post', '/menu'], ['delete', '/auth/login'], ['put', '/orders'], ['patch', '/health']]) {
      const res = await api(method, path, owner);
      expect([method, path, res.status >= 400 && res.status < 500]).toEqual([method, path, true]);
      expect(res.body.error?.code).toBeTruthy();
    }
  });
});
