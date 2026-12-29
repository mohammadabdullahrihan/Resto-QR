import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD } from './helpers.js';
import { seedWorld, tokensOf } from './apiWorld.js';
import { SiteOffer } from '../src/models/SiteOffer.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { toPublicOffer } from '../src/models/dto.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

// D63: the super admin switches a time-limited offer on and off; the public site reads it only while it is really running.
const app = createApp();
const FORBIDDEN_KEY = /hash|secret|token|totp|password|^ip$|^_id$|^id$|actor/i;
const keysDeep = (o, out = []) => {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) (out.push(k), keysDeep(v, out));
  return out;
};
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();
const good = (over = {}) => ({ regularPaisa: 149_900, offerPaisa: 99_900, endsAt: inDays(7), labelBn: 'লঞ্চ অফার', labelEn: 'Launch offer', ...over });
let tokens;
let superToken;
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const put = (body, token = superToken) => request(app).put('/api/v1/super/offer').set(auth(token)).send(body);

beforeAll(async () => {
  await startDb();
  await clearDb();
  const world = await seedWorld(app, 'alpha');
  await makeSuperadmin();
  tokens = tokensOf(world);
  superToken = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
}, 120_000);
afterAll(stopDb);
beforeEach(async () => {
  await runUnscoped(() => SiteOffer.deleteMany({}));
});

describe('GET /public/offer', () => {
  test('is null with no offer, and always carries the server clock', async () => {
    const res = await request(app).get('/api/v1/public/offer');
    expect(res.status).toBe(200);
    expect(res.body.offer).toBeNull();
    expect(Number.isNaN(Date.parse(res.body.serverNow))).toBe(false);
  });

  test('shows a running offer with the saving worked out, and no ids or audit data', async () => {
    expect((await put(good())).status).toBe(200);
    const res = await request(app).get('/api/v1/public/offer');
    expect(res.body.offer).toMatchObject({ regularPaisa: 149_900, offerPaisa: 99_900, savePaisa: 50_000, percentOff: 33, labelBn: 'লঞ্চ অফার', labelEn: 'Launch offer' });
    expect(keysDeep(res.body).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
  });

  test('an offer whose end has passed is not shown, even though it is still switched on', async () => {
    await put(good());
    await runUnscoped(() => SiteOffer.updateOne({ key: 'main' }, { $set: { endsAt: new Date(Date.now() - 1000) } }));
    expect((await request(app).get('/api/v1/public/offer')).body.offer).toBeNull();
  });

  test('a switched-off offer is not shown', async () => {
    await put(good());
    await request(app).delete('/api/v1/super/offer').set(auth(superToken));
    expect((await request(app).get('/api/v1/public/offer')).body.offer).toBeNull();
  });
});

describe('PUT /super/offer', () => {
  test('starts the offer, keeps a trail with before and after, and a second call changes it', async () => {
    // The audit log is append-only, so earlier tests' rows stay: this test counts only what it adds.
    const known = await runUnscoped(() => AuditLog.countDocuments({ action: 'offer.set' }));
    const first = await put(good());
    expect(first.body.offer).toMatchObject({ active: true, running: true, regularPaisa: 149_900, offerPaisa: 99_900 });
    const second = await put(good({ offerPaisa: 89_900 }));
    expect(second.body.offer.offerPaisa).toBe(89_900);
    expect(second.body.offer.startedAt).toBe(first.body.offer.startedAt); // a change to a running offer is not a new start
    const trail = (await runUnscoped(() => AuditLog.find({ action: 'offer.set' }).sort({ createdAt: 1 }).lean())).slice(known);
    expect(trail).toHaveLength(2);
    expect(trail[0].before).toBeNull();
    expect(trail[1].before.offerPaisa).toBe(99_900);
    expect(trail[1].after.offerPaisa).toBe(89_900);
  });

  test('clears a label that is left empty', async () => {
    await put(good());
    const res = await put(good({ labelBn: '', labelEn: undefined }));
    expect(res.body.offer.labelBn).toBeNull();
    expect(res.body.offer.labelEn).toBeNull();
  });

  test.each([
    ['an offer price that is not lower than the regular price', good({ offerPaisa: 149_900 })],
    ['an offer price above the regular price', good({ offerPaisa: 200_000 })],
    ['an end in the past', good({ endsAt: inDays(-1) })],
    ['an end less than a minute away', good({ endsAt: new Date(Date.now() + 5000).toISOString() })],
    ['an end more than 90 days away', good({ endsAt: inDays(91) })],
    ['a price with a fraction of a paisa', good({ offerPaisa: 99_900.5 })],
    ['a price below the minimum', good({ offerPaisa: 50 })],
    ['an end that is not a date', good({ endsAt: 'tomorrow' })],
    ['an unknown field', { ...good(), active: false }],
  ])('refuses %s', async (_name, body) => {
    const res = await put(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('DELETE /super/offer', () => {
  test('ends a running offer, audits it and is safe to repeat', async () => {
    const known = await runUnscoped(() => AuditLog.countDocuments({ action: 'offer.end' }));
    await put(good());
    const res = await request(app).delete('/api/v1/super/offer').set(auth(superToken));
    expect(res.status).toBe(200);
    expect(res.body.offer).toMatchObject({ active: false, running: false });
    expect((await request(app).delete('/api/v1/super/offer').set(auth(superToken))).status).toBe(200);
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'offer.end' }))).toBe(known + 1); // the repeat changed nothing
  });

  test('is a 404 when there has never been an offer', async () => {
    expect((await request(app).delete('/api/v1/super/offer').set(auth(superToken))).status).toBe(404);
  });
});

describe('who may manage the offer', () => {
  test('no token is 401 and every restaurant role is 403', async () => {
    for (const m of ['get', 'put', 'delete']) expect((await request(app)[m]('/api/v1/super/offer').send(good())).status).toBe(401);
    for (const role of ['owner', 'manager', 'cashier', 'waiter', 'kitchen']) {
      for (const m of ['get', 'put', 'delete']) {
        const res = await request(app)[m]('/api/v1/super/offer').set(auth(tokens[role])).send(good());
        expect([403, 401]).toContain(res.status);
      }
    }
  });

  test('GET /super/offer returns the offer for the super admin and null when none', async () => {
    expect((await request(app).get('/api/v1/super/offer').set(auth(superToken))).body.offer).toBeNull();
    await put(good());
    expect((await request(app).get('/api/v1/super/offer').set(auth(superToken))).body.offer).toMatchObject({ running: true });
  });
});

describe('toPublicOffer', () => {
  test('lists exactly the public fields', () => {
    const out = toPublicOffer({ _id: 'x', key: 'main', active: true, regularPaisa: 100_000, offerPaisa: 75_000, endsAt: new Date(), startedAt: new Date(), labelBn: null });
    expect(Object.keys(out).sort()).toEqual(['endsAt', 'labelBn', 'labelEn', 'offerPaisa', 'percentOff', 'regularPaisa', 'savePaisa']);
    expect(out.percentOff).toBe(25);
  });
});
