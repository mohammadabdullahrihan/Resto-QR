import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('rq_refresh='));

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

describe('GET /health', () => {
  test('reports db up', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
  });
});

describe('password login', () => {
  test('succeeds and sets an httpOnly refresh cookie', async () => {
    await makeRestaurant('alpha');
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'correct-horse-battery' });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ role: 'owner', email: 'owner@alpha.test' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|pinHash|lockedUntil|failedLoginAttempts|approval/);
    expect(res.body.user).toMatchObject({ isActive: true, mustChangePassword: false });
    expect(cookieOf(res)).toMatch(/HttpOnly/i);
    expect(cookieOf(res)).toMatch(/SameSite=Strict/i);
  });

  test('wrong password and unknown email give the same error', async () => {
    await makeRestaurant('alpha');
    const bad = await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'nope' });
    const unknown = await request(app).post('/api/v1/auth/login').send({ email: 'ghost@alpha.test', password: 'nope' });
    expect(bad.status).toBe(401);
    expect(bad.body).toEqual(unknown.body);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  test('locks the account after 5 failures', async () => {
    await makeRestaurant('alpha');
    for (let i = 0; i < 5; i++) {
      await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'wrong' });
    }
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'correct-horse-battery' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  test('blocks login for a suspended restaurant', async () => {
    await makeRestaurant('alpha', { suspended: true });
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'correct-horse-battery' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  test('rejects NoSQL operator injection', async () => {
    await makeRestaurant('alpha');
    const res = await request(app).post('/api/v1/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
  });
});

describe('pin login', () => {
  test('logs a waiter in by restaurant slug + PIN', async () => {
    await makeRestaurant('alpha');
    const res = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '4321' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('waiter');
  });

  test('a PIN from another restaurant does not work', async () => {
    await makeRestaurant('alpha');
    const beta = await makeRestaurant('beta');
    await runUnscoped(async () => {
      const w = await User.findOne({ restaurantId: beta.restaurant._id, role: 'waiter' });
      expect(w).toBeTruthy();
    });
    const res = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '9999' });
    expect(res.status).toBe(401);
  });

  test('rate-limits to 5 wrong PINs', async () => {
    process.env.TEST_RATE_LIMIT = '1';
    try {
      const limited = createApp();
      await makeRestaurant('alpha');
      let last;
      for (let i = 0; i < 6; i++) last = await request(limited).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '0000' });
      expect(last.status).toBe(429);
    } finally {
      delete process.env.TEST_RATE_LIMIT;
    }
  });
});

describe('access control', () => {
  test('/me requires a token and returns the current user', async () => {
    await makeRestaurant('alpha');
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'correct-horse-battery' });
    const me = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('owner@alpha.test');
  });

  test('a garbage token is rejected', async () => {
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer not.a.jwt');
    expect(res.status).toBe(401);
  });
});

describe('refresh rotation', () => {
  afterEach(() => {
    env.REFRESH_REUSE_GRACE_SECONDS = 10;
  });

  test('a just-used token can be retried inside the grace window (lost response)', async () => {
    await makeRestaurant('alpha');
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'correct-horse-battery' });
    const first = cookieOf(login).split(';')[0];
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', first)).status).toBe(200);
    const retry = await request(app).post('/api/v1/auth/refresh').set('Cookie', first);
    expect(retry.status).toBe(200);
  });

  test('rotates, and reuse of the old token after the grace window revokes the family', async () => {
    env.REFRESH_REUSE_GRACE_SECONDS = 0;
    await makeRestaurant('alpha');
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'correct-horse-battery' });
    const first = cookieOf(login).split(';')[0];

    const rotated = await request(app).post('/api/v1/auth/refresh').set('Cookie', first);
    expect(rotated.status).toBe(200);
    const second = cookieOf(rotated).split(';')[0];
    expect(second).not.toBe(first);

    const reuse = await request(app).post('/api/v1/auth/refresh').set('Cookie', first);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('REFRESH_REUSED');

    // the legitimate newer token is now dead too
    const afterRevoke = await request(app).post('/api/v1/auth/refresh').set('Cookie', second);
    expect(afterRevoke.status).toBe(401);
  });

  test('logout revokes the session', async () => {
    await makeRestaurant('alpha');
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'owner@alpha.test', password: 'correct-horse-battery' });
    const c = cookieOf(login).split(';')[0];
    expect((await request(app).post('/api/v1/auth/logout').set('Cookie', c)).status).toBe(204);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', c)).status).toBe(401);
  });
});
