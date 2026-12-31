import { jest } from '@jest/globals';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { seedWorld } from './apiWorld.js';
import { PushSubscription } from '../src/models/PushSubscription.js';
import { Table } from '../src/models/Table.js';
import { isPushEndpoint, keepAlive, setTransport } from '../src/modules/push/push.service.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

// D96: staff phones get an alert for a new order, a call and a kitchen ticket. Free Web Push from this server; off unless the
// VAPID values are set. The address a browser hands over is only ever one of the browsers' own push services.
const app = createApp();
let A;
let B;
let sent;
const saved = { pub: env.VAPID_PUBLIC_KEY, priv: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT };

const KEYS = { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' };
const fcm = (id) => `https://fcm.googleapis.com/fcm/send/${id}`;
const subscribe = (w, role, endpoint) => request(app).post('/api/v1/push/subscribe').set(bearer(w[role].token)).send({ endpoint, keys: KEYS });
const stored = () => runUnscoped(() => PushSubscription.find({}).lean());
const place = (w, itemId = w.ids.itemId) => w.call(w.openGuestToken, 'post', '/public/orders', { clientOrderId: crypto.randomUUID(), items: [{ menuItemId: itemId, qty: 2 }] });
// The alert is sent after the response, so wait until it has gone out (or a short time passes when none is expected).
const settle = async (until) => {
  for (let i = 0; i < 40 && !until(); i++) await new Promise((r) => setTimeout(r, 25));
  await new Promise((r) => setTimeout(r, 60));
};

beforeAll(async () => {
  await startDb();
  await clearDb();
  A = await seedWorld(app, 'alpha');
  B = await seedWorld(app, 'beta');
}, 180_000);
afterAll(stopDb);
beforeEach(async () => {
  env.VAPID_PUBLIC_KEY = 'BPublicKeyForTests';
  env.VAPID_PRIVATE_KEY = 'privateKeyForTests';
  env.VAPID_SUBJECT = 'mailto:ops@example.test';
  sent = [];
  setTransport(async (subscription, payload) => {
    sent.push({ endpoint: subscription.endpoint, payload });
  });
  await runUnscoped(() => PushSubscription.deleteMany({}));
});
afterEach(() => {
  env.VAPID_PUBLIC_KEY = saved.pub;
  env.VAPID_PRIVATE_KEY = saved.priv;
  env.VAPID_SUBJECT = saved.subject;
});

describe('which addresses are accepted', () => {
  test.each([
    [fcm('abc'), true],
    ['https://updates.push.services.mozilla.com/wpush/v2/abc', true],
    ['https://web.push.apple.com/QabC', true],
    ['https://wns2-par02p.notify.windows.com/w/?token=abc', true],
    ['http://fcm.googleapis.com/fcm/send/abc', false], // not https
    ['https://fcm.googleapis.com:8443/fcm/send/abc', false], // a port
    ['https://user:pw@fcm.googleapis.com/fcm/send/abc', false], // credentials
    ['https://fcm.googleapis.com.evil.example/fcm/send/abc', false], // a look-alike host
    ['https://evilfcm.googleapis.com/x', false], // not the service's own name
    ['https://169.254.169.254/latest/meta-data', false], // this machine's cloud metadata
    ['https://localhost/x', false],
    ['https://10.0.0.5/x', false],
    ['not a url', false],
  ])('%s → %s', (endpoint, ok) => {
    expect(isPushEndpoint(endpoint)).toBe(ok);
  });
});

describe('GET /push/config and subscribing', () => {
  test('hands out the public key to any staff role, and null when the server has no keys', async () => {
    expect((await request(app).get('/api/v1/push/config').set(bearer(A.waiter.token))).body).toEqual({ publicKey: 'BPublicKeyForTests' });
    env.VAPID_PRIVATE_KEY = undefined;
    expect((await request(app).get('/api/v1/push/config').set(bearer(A.kitchen.token))).body).toEqual({ publicKey: null });
  });

  test('a waiter registers a phone; it is stored with their restaurant and role and never echoed back', async () => {
    const res = await subscribe(A, 'waiter', fcm('w1'));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true });
    const [row] = await stored();
    expect(row).toMatchObject({ role: 'waiter', endpoint: fcm('w1') });
    expect(String(row.restaurantId)).toBe(String(A.restaurant._id));
  });

  test('accepts what a real browser sends (toJSON() has expirationTime: null) and stores nothing extra', async () => {
    const res = await request(app).post('/api/v1/push/subscribe').set(bearer(A.waiter.token)).send({ endpoint: fcm('real'), expirationTime: null, keys: KEYS });
    expect(res.status).toBe(201);
    const [row] = await stored();
    expect(row.expirationTime).toBeUndefined();
  });

  test.each([
    ['an address that is not a browser push service', { endpoint: 'https://169.254.169.254/x', keys: KEYS }],
    ['keys with odd characters', { endpoint: fcm('x'), keys: { p256dh: '<script>alert(1)</script>', auth: KEYS.auth } }],
    ['missing keys', { endpoint: fcm('x') }],
    ['an unknown field', { endpoint: fcm('x'), keys: KEYS, role: 'owner' }],
  ])('refuses %s', async (_name, body) => {
    const res = await request(app).post('/api/v1/push/subscribe').set(bearer(A.waiter.token)).send(body);
    expect(res.status).toBe(400);
    expect(await stored()).toHaveLength(0);
  });

  test('the same phone signing in at another restaurant moves, it is never two rows', async () => {
    await subscribe(A, 'waiter', fcm('shared'));
    await subscribe(B, 'waiter', fcm('shared'));
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(String(rows[0].restaurantId)).toBe(String(B.restaurant._id));
  });

  test('unsubscribing removes only the caller\'s own phone', async () => {
    await subscribe(A, 'waiter', fcm('mine'));
    await subscribe(A, 'kitchen', fcm('theirs'));
    const res = await request(app).delete('/api/v1/push/subscribe').set(bearer(A.waiter.token)).send({ endpoint: fcm('theirs') });
    expect(res.status).toBe(200);
    expect((await stored()).map((r) => r.endpoint).sort()).toEqual([fcm('mine'), fcm('theirs')].sort()); // someone else's phone stays
    await request(app).delete('/api/v1/push/subscribe').set(bearer(A.waiter.token)).send({ endpoint: fcm('mine') });
    expect((await stored()).map((r) => r.endpoint)).toEqual([fcm('theirs')]);
  });
});

describe('who gets which alert', () => {
  test('a new guest order alerts waiters, managers and owners (not kitchen, not cashier), with no money or guest text', async () => {
    await subscribe(A, 'waiter', fcm('waiter'));
    await subscribe(A, 'manager', fcm('manager'));
    await subscribe(A, 'owner', fcm('owner'));
    await subscribe(A, 'kitchen', fcm('kitchen'));
    await subscribe(A, 'cashier', fcm('cashier'));
    expect((await place(A)).status).toBe(201);
    await settle(() => sent.length >= 3);
    expect(sent.map((s) => s.endpoint).sort()).toEqual([fcm('manager'), fcm('owner'), fcm('waiter')].sort());
    const { payload } = sent[0];
    expect(Object.keys(payload).sort()).toEqual(['body', 'tag', 'title', 'url']);
    expect(payload).toMatchObject({ title: 'নতুন অর্ডার', url: '/staff/waiter' });
    expect(payload.body).toContain('alpha-SECRET-table');
    expect(`${payload.title} ${payload.body}`).not.toMatch(/৳|\d{4,}|SECRET-note/); // the words say no price, no phone-like number, no note (the tag is an id)
  });

  test('confirming sends the kitchen ticket to the kitchen only', async () => {
    await subscribe(A, 'kitchen', fcm('kitchen'));
    await subscribe(A, 'waiter', fcm('waiter'));
    const { order } = (await place(A)).body;
    await settle(() => sent.length >= 1);
    sent.length = 0;
    expect((await A.call(A.waiter.token, 'patch', `/orders/${order.id}/confirm`, {})).status).toBe(200);
    await settle(() => sent.length >= 1);
    expect(sent.map((s) => s.endpoint)).toEqual([fcm('kitchen')]);
    expect(sent[0].payload).toMatchObject({ title: 'রান্নাঘরে নতুন অর্ডার', url: '/staff/kitchen' });
  });

  test('"call the waiter" goes to floor staff; "bill please" also reaches the cashier', async () => {
    await subscribe(A, 'waiter', fcm('waiter'));
    await subscribe(A, 'cashier', fcm('cashier'));
    await subscribe(A, 'kitchen', fcm('kitchen'));
    await runUnscoped(() => Table.updateMany({}, { $unset: { lastCallAt: 1 } })); // the seeded evening already called once: lift the 60 s cooldown
    const call = await A.call(A.openGuestToken, 'post', '/public/calls', { type: 'waiter' });
    expect(call.status).toBe(201);
    await settle(() => sent.length >= 1);
    expect(sent.map((s) => s.endpoint)).toEqual([fcm('waiter')]);
    expect(sent[0].payload.title).toBe('ওয়েটার ডাকছে');

    sent.length = 0;
    expect((await A.call(A.openGuestToken, 'post', '/public/calls', { type: 'bill' })).status).toBe(201);
    await settle(() => sent.length >= 2);
    expect(sent.map((s) => s.endpoint).sort()).toEqual([fcm('cashier'), fcm('waiter')].sort());
    expect(sent.find((s) => s.endpoint === fcm('cashier')).payload).toMatchObject({ title: 'বিল চাইছে', url: '/staff/cashier' });
  });

  test("another restaurant's phones are never alerted", async () => {
    await subscribe(B, 'waiter', fcm('beta-waiter'));
    expect((await place(A)).status).toBe(201);
    await settle(() => false);
    expect(sent).toEqual([]);
  });
});

describe('when sending goes wrong, or is off', () => {
  test('a phone the push service says is gone (410) is forgotten; any other failure keeps it; the order is saved either way', async () => {
    await subscribe(A, 'waiter', fcm('gone'));
    await subscribe(A, 'manager', fcm('flaky'));
    setTransport(async (subscription) => {
      throw Object.assign(new Error('x'), { statusCode: subscription.endpoint === fcm('gone') ? 410 : 500 });
    });
    const res = await place(A);
    expect(res.status).toBe(201);
    await settle(() => false);
    expect((await stored()).map((r) => r.endpoint)).toEqual([fcm('flaky')]);
  });

  test('with no VAPID keys nothing is sent and the order still works', async () => {
    await subscribe(A, 'waiter', fcm('waiter'));
    env.VAPID_SUBJECT = undefined;
    expect((await place(A)).status).toBe(201);
    await settle(() => false);
    expect(sent).toEqual([]);
  });
});

describe('on Vercel the alert outlives the response (D104)', () => {
  const KEY = Symbol.for('@vercel/request-context');
  afterEach(() => delete globalThis[KEY]);

  test('the push work is handed to the platform\'s waitUntil, and the order still answers 201', async () => {
    const waitUntil = jest.fn();
    globalThis[KEY] = { get: () => ({ waitUntil }) };
    await subscribe(A, 'waiter', fcm('w1'));
    expect((await place(A)).status).toBe(201);
    await settle(() => sent.length > 0);
    expect(waitUntil).toHaveBeenCalled();
    expect(waitUntil.mock.calls[0][0]).toBeInstanceOf(Promise);
    expect(sent.length).toBeGreaterThan(0);
  });

  test('keepAlive returns the same promise, and does nothing without a request context or when the context throws', async () => {
    const p = Promise.resolve(1);
    expect(keepAlive(p)).toBe(p);
    globalThis[KEY] = { get: () => { throw new Error('no context'); } };
    expect(keepAlive(p)).toBe(p);
  });
});
