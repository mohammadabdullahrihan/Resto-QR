import { jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import * as Sentry from '@sentry/node';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { initSentry, closeSentry, isSentryActive, scrubEvent, scrubString, scrubValue, scrubBreadcrumb, captureServerError } from '../src/config/sentry.js';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJlLXNpZ25hdHVyZQ';
const QR_TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

describe('scrubbing (pure)', () => {
  test('redacts emails, phones, JWTs, bearer tokens, db credentials and long hex in strings', () => {
    const out = scrubString(`owner@demo.test 01712345678 +8801912345678 ${JWT} Bearer abc.def mongodb+srv://user:pw@cluster.example/db ${QR_TOKEN}`);
    expect(out).not.toMatch(/owner@demo|01712345678|01912345678|eyJ|abc\.def|user:pw|a1b2c3d4/);
    expect(out).toContain('[email]');
    expect(out).toContain('[phone]');
  });

  test('redacts a table QR token inside a URL', () => {
    expect(scrubString('GET /api/v1/public/r/demo/t/Ab3dEf6hIj9lMn2pQr5tUv failed')).toBe('GET /api/v1/public/r/demo/t/[token] failed');
  });

  test('keeps ordinary text and short ids readable', () => {
    expect(scrubString('Cast to ObjectId failed for 64b7f0c2a1b2c3d4e5f60718')).toBe('Cast to ObjectId failed for 64b7f0c2a1b2c3d4e5f60718');
  });

  test('redacts sensitive keys at any depth', () => {
    const out = scrubValue({ a: { password: 'x', pin: '1234', pinHash: 'h', authorization: 'Bearer z', cookie: 'c', email: 'a@b.co', ok: 'fine', list: [{ refreshToken: 't', n: 1 }] } });
    expect(out).toEqual({ a: { password: '[redacted]', pin: '[redacted]', pinHash: '[redacted]', authorization: '[redacted]', cookie: '[redacted]', email: '[redacted]', ok: 'fine', list: [{ refreshToken: '[redacted]', n: 1 }] } });
  });

  test('scrubEvent drops request data, headers, cookies, query, url, user pii, frame vars and hostname', () => {
    const event = {
      message: 'failed for owner@demo.test',
      server_name: 'prod-host-1',
      request: {
        method: 'POST',
        url: `https://api.example/api/v1/public/r/demo/t/${QR_TOKEN}?pin=1234`,
        query_string: 'pin=1234',
        headers: { authorization: `Bearer ${JWT}`, cookie: 'rt=secret' },
        cookies: { rt: 'secret' },
        data: { email: 'owner@demo.test', password: 'hunter2hunter2', pin: '1234' },
      },
      user: { id: 'u1', email: 'owner@demo.test', username: 'owner', ip_address: '1.2.3.4' },
      exception: { values: [{ type: 'Error', value: `bad token ${JWT} for owner@demo.test`, stacktrace: { frames: [{ filename: 'a.js', vars: { password: 'x' } }] } }] },
      extra: { body: { pin: '1234' }, note: 'call 01712345678' },
      breadcrumbs: [{ category: 'console', message: 'owner@demo.test' }, { category: 'http', data: { url: 'x' } }, { category: 'app', message: 'hi owner@demo.test', data: { token: 't', n: 1 } }],
    };
    const out = scrubEvent(event);
    const json = JSON.stringify(out);
    for (const secret of ['owner@demo.test', 'hunter2', '1234', JWT, QR_TOKEN, 'rt=secret', '1.2.3.4', 'prod-host-1', '01712345678', 'username']) expect(json).not.toContain(secret);
    expect(out.request).toEqual({ method: 'POST' });
    expect(out.user).toEqual({ id: 'u1' });
    expect(out.exception.values[0].stacktrace.frames[0].vars).toBeUndefined();
    expect(out.breadcrumbs).toHaveLength(1);
    expect(out.breadcrumbs[0].data).toEqual({ token: '[redacted]', n: 1 });
  });

  test('scrubBreadcrumb drops console/http crumbs', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'x' })).toBeNull();
    expect(scrubBreadcrumb({ category: 'fetch', data: { url: 'x' } })).toBeNull();
    expect(scrubBreadcrumb(null)).toBeNull();
  });
});

describe('without a DSN', () => {
  test('is a no-op', async () => {
    expect(initSentry()).toBe(false);
    expect(isSentryActive()).toBe(false);
    expect(() => captureServerError(new Error('x'), {})).not.toThrow();
    await closeSentry();
  });
});

describe('with a DSN (fake transport)', () => {
  const sent = [];
  const transport = () => ({
    send: async (envelope) => {
      sent.push(envelope);
      return {};
    },
    flush: async () => true,
  });

  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {}); // Sentry warns that module hooks cannot run inside Jest
    sent.length = 0;
    initSentry({ dsn: 'https://publickey@o0.ingest.sentry.io/0', transport, release: 'restoqr-api@test' });
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await closeSentry();
  });

  const events = () => sent.flatMap(([, items]) => items.filter(([h]) => h.type === 'event').map(([, payload]) => payload));

  function app() {
    const a = express();
    a.use(express.json());
    a.use((req, _res, next) => {
      req.user = { id: 'user-1', role: 'owner', restaurantId: 'rest-1', email: 'owner@demo.test' };
      next();
    });
    a.post('/boom/:token', () => {
      throw new Error(`exploded for owner@demo.test with ${JWT}`);
    });
    a.use(errorHandler);
    return a;
  }

  test('reports an unexpected 500 with release, route pattern and ids only, nothing sensitive', async () => {
    expect(isSentryActive()).toBe(true);
    const res = await request(app())
      .post(`/boom/${QR_TOKEN}?pin=1234`)
      .set('Authorization', `Bearer ${JWT}`)
      .set('Cookie', 'rt=very-secret-refresh')
      .send({ email: 'owner@demo.test', password: 'hunter2hunter2', pin: '1234' });
    expect(res.status).toBe(500);
    await Sentry.flush(2000);

    const [event] = events();
    expect(event).toBeDefined();
    expect(event.release).toBe('restoqr-api@test');
    expect(event.tags.route).toBe('POST unmatched'.replace('unmatched', '/boom/:token'));
    expect(event.tags.restaurantId).toBe('rest-1');
    expect(event.user).toEqual({ id: 'user-1' });
    const json = JSON.stringify(event);
    for (const secret of ['owner@demo.test', 'hunter2', JWT, QR_TOKEN, 'very-secret-refresh', '"1234"', 'pin=1234']) expect(json).not.toContain(secret);
    expect(event.request?.data).toBeUndefined();
    expect(event.request?.headers).toBeUndefined();
    expect(event.request?.cookies).toBeUndefined();
    expect(event.request?.url).toBeUndefined();
    expect(event.transaction).toBe('POST /boom/:token');
    expect(event.contexts.trace.trace_id).toMatch(/^[a-f0-9]{32}$/);
  });

  test('does not report expected errors (AppError, bad JSON)', async () => {
    const a = express();
    a.use(express.json());
    a.use(errorHandler);
    await request(a).post('/x').set('Content-Type', 'application/json').send('{bad');
    await Sentry.flush(2000);
    expect(events()).toHaveLength(0);
  });
});
