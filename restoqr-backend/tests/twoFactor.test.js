import { jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { runUnscoped } from '../src/utils/tenantContext.js';
import * as totp from '../src/utils/totp.js';
import { seal, open } from '../src/utils/secretBox.js';
import { resetTwoFactor } from '../src/modules/auth/twoFactor.service.js';
import { startDb, stopDb, clearDb, makeSuperadmin, makeWorld, SUPER_EMAIL, SUPER_PASSWORD, bearer } from './helpers.js';

const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

describe('TOTP (RFC 6238 test vectors, SHA-1)', () => {
  const secret = totp.base32Encode(Buffer.from('12345678901234567890'));
  test.each([
    [59, '94287082'],
    [1111111109, '07081804'],
    [1111111111, '14050471'],
    [1234567890, '89005924'],
    [2000000000, '69279037'],
    [20000000000, '65353130'],
  ])('at t=%i the 8-digit code is %s', (t, expected) => {
    expect(totp.generate(secret, t * 1000, 8)).toBe(expected);
  });

  test('base32 round-trips and rejects junk', () => {
    const raw = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    expect(totp.base32Decode(totp.base32Encode(raw)).equals(raw)).toBe(true);
    expect(totp.base32Decode('jbsw y3dp-ehpk 3pxp').equals(totp.base32Decode('JBSWY3DPEHPK3PXP'))).toBe(true); // spaces, dashes and case are ignored
    expect(() => totp.base32Decode('not*base32')).toThrow();
  });

  test('accepts one step of drift either way, nothing further, and never a replay', () => {
    const now = 1_700_000_000_000;
    const at = (offsetSteps) => totp.generate(secret, now + offsetSteps * 30_000);
    const step = totp.stepOf(now);
    expect(totp.verify(secret, at(0), { nowMs: now })).toBe(step);
    expect(totp.verify(secret, at(-1), { nowMs: now })).toBe(step - 1);
    expect(totp.verify(secret, at(1), { nowMs: now })).toBe(step + 1);
    expect(totp.verify(secret, at(2), { nowMs: now })).toBeNull();
    expect(totp.verify(secret, at(-2), { nowMs: now })).toBeNull();
    expect(totp.verify(secret, at(0), { nowMs: now, afterStep: step })).toBeNull(); // already used
    expect(totp.verify(secret, at(-1), { nowMs: now, afterStep: step })).toBeNull(); // older than the last one used
    for (const bad of ['', '12345', '1234567', 'abcdef', '12 345', null, undefined]) expect(totp.verify(secret, bad, { nowMs: now })).toBeNull();
  });

  test('the otpauth URI carries the issuer and no stray characters', () => {
    const uri = totp.otpauthUri({ secret: 'ABC', account: 'a+b@x.test' });
    expect(uri).toBe('otpauth://totp/RestoQR%3Aa%2Bb%40x.test?secret=ABC&issuer=RestoQR&algorithm=SHA1&digits=6&period=30');
  });
});

describe('secretBox (AES-256-GCM)', () => {
  test('round-trips, uses a fresh IV every time, and refuses tampering', () => {
    const a = seal('JBSWY3DPEHPK3PXP');
    const b = seal('JBSWY3DPEHPK3PXP');
    expect(a).not.toBe(b);
    expect(a).not.toContain('JBSWY3DPEHPK3PXP');
    expect(open(a)).toBe('JBSWY3DPEHPK3PXP');
    const [v, iv, tag, data] = a.split('.');
    const flipped = `${v}.${iv}.${tag}.${data.slice(0, -2)}${data.endsWith('AA') ? 'BB' : 'AA'}`;
    expect(() => open(flipped)).toThrow();
    expect(() => open(`v2.${iv}.${tag}.${data}`)).toThrow(/unsupported/);
    expect(() => open('garbage')).toThrow();
  });
});

// ---- the API, with a controllable clock (codes move every 30 s; a used code must not work twice) ----
let offsetMs = 0;
const realNow = Date.now.bind(Date);
beforeEach(() => {
  offsetMs = 0;
  jest.spyOn(Date, 'now').mockImplementation(() => realNow() + offsetMs);
  env.SUPERADMIN_2FA_REQUIRED = true;
});
afterEach(() => {
  jest.restoreAllMocks();
  env.SUPERADMIN_2FA_REQUIRED = false;
});
const tick = (seconds) => {
  offsetMs += seconds * 1000;
};

const post = (path, body, token) => {
  const r = request(app).post(`/api/v1${path}`);
  if (token) r.set(bearer(token));
  return r.send(body);
};
const login = () => post('/auth/login', { email: SUPER_EMAIL, password: SUPER_PASSWORD });

async function enrolled() {
  await makeSuperadmin();
  const first = await login();
  expect(first.status).toBe(200);
  const limitedToken = first.body.accessToken;
  const { body: seed } = await post('/auth/2fa/enroll', {}, limitedToken);
  const act = await post('/auth/2fa/activate', { code: totp.generate(seed.secret) }, limitedToken);
  expect(act.status).toBe(200);
  return { secret: seed.secret, recoveryCodes: act.body.recoveryCodes, token: act.body.accessToken, activationCode: totp.generate(seed.secret) };
}

describe('enforcement and enrolment', () => {
  test('without enforcement a superadmin signs in as before (development, tests)', async () => {
    env.SUPERADMIN_2FA_REQUIRED = false;
    await makeSuperadmin();
    const res = await login();
    expect((await request(app).get('/api/v1/super/restaurants').set(bearer(res.body.accessToken))).status).toBe(200);
  });

  test('with enforcement a superadmin without 2FA may only enrol: everything else says set it up first', async () => {
    await makeSuperadmin();
    const res = await login();
    expect(res.status).toBe(200);
    const blocked = await request(app).get('/api/v1/super/restaurants').set(bearer(res.body.accessToken));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('TWO_FACTOR_SETUP_REQUIRED');
    expect((await request(app).get('/api/v1/auth/me').set(bearer(res.body.accessToken))).status).toBe(200);
  });

  test('enrol, wrong code refused, right code activates, ten recovery codes are shown once, nothing secret is stored plain', async () => {
    await makeSuperadmin();
    const limited = (await login()).body.accessToken;

    expect((await post('/auth/2fa/activate', { code: '123456' }, limited)).body.error.code).toBe('TWO_FACTOR_NOT_STARTED');
    const seed = (await post('/auth/2fa/enroll', {}, limited)).body;
    expect(seed.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(seed.otpauthUri).toContain(`secret=${seed.secret}`);

    const wrong = await post('/auth/2fa/activate', { code: totp.generate(seed.secret, realNow() + 10 * 60_000) }, limited);
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('TWO_FACTOR_INVALID');
    expect((await post('/auth/2fa/activate', { code: 'abcdef' }, limited)).status).toBe(400);

    const ok = await post('/auth/2fa/activate', { code: totp.generate(seed.secret) }, limited);
    expect(ok.status).toBe(200);
    expect(ok.body.recoveryCodes).toHaveLength(10);
    expect(new Set(ok.body.recoveryCodes).size).toBe(10);
    expect(ok.body.recoveryCodes[0]).toMatch(/^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/);
    expect((await request(app).get('/api/v1/super/restaurants').set(bearer(ok.body.accessToken))).status).toBe(200);
    expect(JSON.stringify(ok.body.user)).not.toMatch(/totp|secret|recovery/i);

    const stored = await runUnscoped(() => User.findOne({ email: SUPER_EMAIL }).select('+totpSecret +recoveryCodes').lean());
    expect(stored.totpEnabled).toBe(true);
    expect(stored.totpSecret).not.toContain(seed.secret);
    expect(open(stored.totpSecret)).toBe(seed.secret);
    expect(JSON.stringify(stored.recoveryCodes)).not.toContain(ok.body.recoveryCodes[0].replace(/-/g, ''));
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'auth.2fa_enable' }))).toBe(1);

    expect((await post('/auth/2fa/enroll', {}, ok.body.accessToken)).body.error.code).toBe('TWO_FACTOR_ALREADY_ENABLED');
    expect((await post('/auth/2fa/activate', { code: totp.generate(seed.secret) }, ok.body.accessToken)).body.error.code).toBe('TWO_FACTOR_ALREADY_ENABLED');
  });

  test('only a superadmin can enrol, and not while a temporary password is still pending', async () => {
    const w = await makeWorld(request, app);
    expect((await post('/auth/2fa/enroll', {}, w.owner.token)).status).toBe(403);
    expect((await post('/auth/2fa/activate', { code: '123456' }, w.owner.token)).status).toBe(403);
    expect((await post('/auth/2fa/enroll', {})).status).toBe(401);

    await makeSuperadmin();
    await runUnscoped(() => User.updateOne({ email: SUPER_EMAIL }, { mustChangePassword: true }, { unscoped: true }));
    const token = (await login()).body.accessToken;
    expect((await post('/auth/2fa/enroll', {}, token)).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  test('refreshing keeps the limit until 2FA exists, then lifts it', async () => {
    await makeSuperadmin();
    const agent = request.agent(app);
    const first = await agent.post('/api/v1/auth/login').send({ email: SUPER_EMAIL, password: SUPER_PASSWORD });
    const seed = (await agent.post('/api/v1/auth/2fa/enroll').set(bearer(first.body.accessToken))).body;
    const stillLimited = await agent.post('/api/v1/auth/refresh');
    expect((await request(app).get('/api/v1/super/restaurants').set(bearer(stillLimited.body.accessToken))).body.error.code).toBe('TWO_FACTOR_SETUP_REQUIRED');

    const act = await agent.post('/api/v1/auth/2fa/activate').set(bearer(stillLimited.body.accessToken)).send({ code: totp.generate(seed.secret) });
    expect(act.status).toBe(200);
    const lifted = await agent.post('/api/v1/auth/refresh');
    expect((await request(app).get('/api/v1/super/restaurants').set(bearer(lifted.body.accessToken))).status).toBe(200);
  });

  test('a server without the key refuses to enrol rather than store a plain seed', async () => {
    await makeSuperadmin();
    const limited = (await login()).body.accessToken;
    const key = env.TOTP_ENCRYPTION_KEY;
    env.TOTP_ENCRYPTION_KEY = undefined;
    try {
      const res = await post('/auth/2fa/enroll', {}, limited);
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('TWO_FACTOR_UNAVAILABLE');
    } finally {
      env.TOTP_ENCRYPTION_KEY = key;
    }
  });
});

describe('signing in with a second factor', () => {
  test('the password alone yields only a challenge: no cookie, no access token, and the challenge opens nothing', async () => {
    const e = await enrolled();
    const res = await login();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ twoFactorRequired: true, challengeToken: expect.any(String) });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await request(app).get('/api/v1/super/restaurants').set(bearer(res.body.challengeToken))).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set(bearer(res.body.challengeToken))).status).toBe(401);
    expect(e.secret).toBeTruthy();
  });

  test('a fresh code completes the sign-in; the same code cannot be used twice; a stale one is refused', async () => {
    const e = await enrolled();
    // The activation code's step is already spent, so the very same code is a replay.
    const c1 = (await login()).body.challengeToken;
    const replay = await post('/auth/2fa/verify', { challengeToken: c1, code: e.activationCode });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('TWO_FACTOR_INVALID');

    tick(60);
    const code = totp.generate(e.secret);
    const c2 = (await login()).body.challengeToken;
    const ok = await post('/auth/2fa/verify', { challengeToken: c2, code });
    expect(ok.status).toBe(200);
    expect(ok.body.accessToken).toBeTruthy();
    expect(ok.headers['set-cookie'].join(';')).toMatch(/rq_refresh=/);
    expect((await request(app).get('/api/v1/super/restaurants').set(bearer(ok.body.accessToken))).status).toBe(200);

    const c3 = (await login()).body.challengeToken;
    expect((await post('/auth/2fa/verify', { challengeToken: c3, code })).status).toBe(401); // same code again
  });

  test('two requests racing with the same code: exactly one wins', async () => {
    const e = await enrolled();
    tick(60);
    const code = totp.generate(e.secret);
    const [c1, c2] = [(await login()).body.challengeToken, (await login()).body.challengeToken];
    const results = await Promise.all([post('/auth/2fa/verify', { challengeToken: c1, code }), post('/auth/2fa/verify', { challengeToken: c2, code })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  test('a recovery code works once, in any case and with or without dashes, and is audited', async () => {
    const e = await enrolled();
    const [first, second] = e.recoveryCodes;
    const c1 = (await login()).body.challengeToken;
    const ok = await post('/auth/2fa/verify', { challengeToken: c1, code: first.toUpperCase().replace(/-/g, '') });
    expect(ok.status).toBe(200);
    const c2 = (await login()).body.challengeToken;
    expect((await post('/auth/2fa/verify', { challengeToken: c2, code: first })).body.error.code).toBe('TWO_FACTOR_INVALID');
    expect((await post('/auth/2fa/verify', { challengeToken: c2, code: second })).status).toBe(200);
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'auth.2fa_recovery_used' }))).toBe(2);
  });

  test('five wrong codes lock the account for the same five minutes as wrong passwords', async () => {
    const e = await enrolled();
    const challenge = (await login()).body.challengeToken;
    for (let i = 0; i < 5; i += 1) expect((await post('/auth/2fa/verify', { challengeToken: challenge, code: '000000' })).body.error.code).toBe('TWO_FACTOR_INVALID');
    tick(60);
    const locked = await post('/auth/2fa/verify', { challengeToken: challenge, code: totp.generate(e.secret) });
    expect(locked.status).toBe(401);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    expect((await login()).body.error.code).toBe('ACCOUNT_LOCKED');
  });

  test('expired, forged and wrong-kind challenges are all "sign in again"', async () => {
    const e = await enrolled();
    const challenge = (await login()).body.challengeToken;
    tick(6 * 60);
    expect((await post('/auth/2fa/verify', { challengeToken: challenge, code: totp.generate(e.secret) })).body.error.code).toBe('CHALLENGE_INVALID');
    expect((await post('/auth/2fa/verify', { challengeToken: 'x'.repeat(40), code: '123456' })).body.error.code).toBe('CHALLENGE_INVALID');
    expect((await post('/auth/2fa/verify', { challengeToken: e.token, code: '123456' })).body.error.code).toBe('CHALLENGE_INVALID'); // an access token is not a challenge
    expect((await post('/auth/2fa/verify', { challengeToken: challenge })).status).toBe(400);
    expect((await post('/auth/2fa/verify', { challengeToken: challenge, code: 'hello!' })).status).toBe(400);
  });

  test('a deactivated superadmin cannot finish a pending challenge', async () => {
    const e = await enrolled();
    const challenge = (await login()).body.challengeToken;
    await runUnscoped(() => User.updateOne({ email: SUPER_EMAIL }, { isActive: false }, { unscoped: true }));
    tick(60);
    expect((await post('/auth/2fa/verify', { challengeToken: challenge, code: totp.generate(e.secret) })).body.error.code).toBe('CHALLENGE_INVALID');
  });
});

describe('break-glass reset', () => {
  test('clears the seed and codes, ends every session, is audited, and lets the superadmin enrol again', async () => {
    const e = await enrolled();
    await resetTwoFactor(SUPER_EMAIL.toUpperCase());
    const stored = await runUnscoped(() => User.findOne({ email: SUPER_EMAIL }).select('+totpSecret +recoveryCodes').lean());
    expect(stored.totpEnabled).toBe(false);
    expect(stored.totpSecret).toBeUndefined();
    expect(stored.recoveryCodes).toBeUndefined();
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'auth.2fa_reset' }))).toBe(1);

    const res = await login();
    expect(res.body.twoFactorRequired).toBeUndefined(); // limited session again, ready to enrol
    expect((await request(app).get('/api/v1/super/restaurants').set(bearer(res.body.accessToken))).body.error.code).toBe('TWO_FACTOR_SETUP_REQUIRED');
    expect((await post('/auth/2fa/enroll', {}, res.body.accessToken)).status).toBe(200);
    expect(e.recoveryCodes).toHaveLength(10);
  });

  test('refuses anyone who is not a superadmin', async () => {
    await makeWorld(request, app);
    await expect(resetTwoFactor('owner@alpha.test')).rejects.toMatchObject({ status: 404 });
    await expect(resetTwoFactor('nobody@example.test')).rejects.toMatchObject({ status: 404 });
  });
});
