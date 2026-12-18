import express from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { authenticate } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { startDb, stopDb, clearDb, makeRestaurant, loginAs } from './helpers.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { User } from '../src/models/User.js';
import { runUnscoped } from '../src/utils/tenantContext.js';
import { verifyAccessToken } from '../src/modules/auth/tokens.js';

const app = createApp();
const staffApp = express();
staffApp.get('/staff', authenticate, (req, res) => res.json({ ok: true }));
staffApp.use(errorHandler);

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const OLD = 'correct-horse-battery';
const NEW = 'a-brand-new-password-9';
const change = (token, over = {}, cookie) =>
  request(app).post('/api/v1/auth/change-password').set(auth(token)).set('Cookie', cookie ?? '').send({ currentPassword: OLD, newPassword: NEW, ...over });

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

async function ownerWithTempPassword() {
  const a = await makeRestaurant('alpha');
  await runUnscoped(() => User.updateOne({ _id: a.owner._id }, { mustChangePassword: true }));
  const login = await loginAs(request, app, 'owner@alpha.test', OLD);
  return { a, ...login };
}

describe('temporary password → forced change', () => {
  test('a limited session can reach /me and change-password, nothing else', async () => {
    const { token, body } = await ownerWithTempPassword();
    expect(body.user.mustChangePassword).toBe(true);
    expect(verifyAccessToken(token).lim).toBe('password');

    const me = await request(app).get('/api/v1/auth/me').set(auth(token));
    expect(me.status).toBe(200);
    expect(me.body.user.mustChangePassword).toBe(true);

    const blocked = await request(staffApp).get('/staff').set(auth(token));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  test('refreshing keeps the session limited until the password is changed', async () => {
    const { cookie } = await ownerWithTempPassword();
    const r = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(r.status).toBe(200);
    expect(verifyAccessToken(r.body.accessToken).lim).toBe('password');
  });

  test('changing it lifts the restriction, ends other sessions and writes an audit row', async () => {
    const { a, token, cookie } = await ownerWithTempPassword();
    const res = await change(token, {}, cookie);
    expect(res.status).toBe(200);
    expect(res.body.user.mustChangePassword).toBe(false);
    expect(verifyAccessToken(res.body.accessToken).lim).toBeUndefined();
    const newCookie = res.headers['set-cookie'].find((c) => c.startsWith('rq_refresh=')).split(';')[0];

    expect((await request(staffApp).get('/staff').set(auth(res.body.accessToken))).status).toBe(200);
    // old password dead, new one works, old session dead, new session works
    expect((await loginAs(request, app, 'owner@alpha.test', OLD)).status).toBe(401);
    expect((await loginAs(request, app, 'owner@alpha.test', NEW)).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', newCookie)).status).toBe(200);

    const rows = await runUnscoped(() => AuditLog.find({ action: 'auth.password_change' }));
    expect(rows).toHaveLength(1);
    expect(String(rows[0].restaurantId)).toBe(String(a.restaurant._id));
    expect(JSON.stringify(rows[0])).not.toMatch(/Hash|password":/);
  });
});

describe('change-password validation', () => {
  test('requires authentication', async () => {
    expect((await request(app).post('/api/v1/auth/change-password').send({ currentPassword: OLD, newPassword: NEW })).status).toBe(401);
  });

  test.each([
    ['too short', { newPassword: 'short' }],
    ['identical to the current password', { newPassword: OLD }],
    ['over 72 bytes (bcrypt would silently truncate)', { newPassword: 'ক'.repeat(30) }], // 90 bytes
    ['missing', { newPassword: undefined }],
  ])('rejects a new password that is %s', async (_n, over) => {
    const { token } = await ownerWithTempPassword();
    const res = await change(token, over);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('a Bangla password within 72 bytes is accepted', async () => {
    const { token } = await ownerWithTempPassword();
    expect((await change(token, { newPassword: 'আমারসোনারবাংলা১২৩' })).status).toBe(200); // 17 chars, 51 bytes
  });

  test('wrong current password → 401 and counts toward the account lock', async () => {
    const { token } = await ownerWithTempPassword();
    for (let i = 0; i < 5; i++) expect((await change(token, { currentPassword: 'nope-nope-nope' })).status).toBe(401);
    const locked = await change(token);
    expect(locked.status).toBe(401);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    expect((await loginAs(request, app, 'owner@alpha.test', OLD)).body.error.code).toBe('ACCOUNT_LOCKED');
  });
});
