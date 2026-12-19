import { captureException, initMonitoring, resetMonitoringForTests, setMonitoringSink } from '../src/lib/monitoring.js';
import { scrubEvent, scrubString, scrubValue } from '../src/lib/scrub.js';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJlLXNpZ25hdHVyZQ';
const QR = 'Ab3dEf6hIj9lMn2pQr5tUv';

beforeEach(resetMonitoringForTests);

describe('scrubbing', () => {
  test('strings: emails, phones, JWTs, bearer tokens, QR tokens in URLs', () => {
    const out = scrubString(`owner@demo.test 01712345678 ${JWT} Bearer abc.def /r/demo/t/${QR}`);
    expect(out).not.toMatch(/owner@|01712345678|eyJ|abc\.def|Ab3dEf/);
    expect(out).toContain('/r/demo/t/[token]');
  });

  test('objects: secret-looking keys are redacted at any depth, other values kept', () => {
    expect(scrubValue({ pin: '1234', nested: { password: 'x', authorization: 'y', fine: 'ok' }, list: [{ email: 'a@b.co' }] })).toEqual({
      pin: '[redacted]',
      nested: { password: '[redacted]', authorization: '[redacted]', fine: 'ok' },
      list: [{ email: '[redacted]' }],
    });
  });

  test('events lose request (URL with the QR token, cookies), user, breadcrumbs, transaction and frame vars', () => {
    const out = scrubEvent({
      message: 'x owner@demo.test',
      request: { url: `https://app.example/r/demo/t/${QR}`, headers: { cookie: 'a=b' }, cookies: { a: 'b' }, data: { pin: '1234' } },
      user: { id: '1', email: 'owner@demo.test', ip_address: '1.2.3.4' },
      breadcrumbs: [{ category: 'navigation', data: { to: `/r/demo/t/${QR}` } }],
      transaction: `/r/demo/t/${QR}`,
      exception: { values: [{ value: `bad ${JWT}`, stacktrace: { frames: [{ filename: `https://app.example/r/demo/t/${QR}/a.js`, vars: { pin: '1' } }] } }] },
      extra: { token: 't', note: 'call 01712345678' },
    });
    const json = JSON.stringify(out);
    for (const secret of ['owner@demo.test', QR, JWT, '1.2.3.4', 'a=b', '1234', '01712345678']) expect(json).not.toContain(secret);
    expect(out.request).toBeUndefined();
    expect(out.user).toBeUndefined();
    expect(out.breadcrumbs).toBeUndefined();
    expect(out.exception.values[0].stacktrace.frames[0].vars).toBeUndefined();
  });
});

describe('initMonitoring', () => {
  const fakeSentry = () => {
    const S = { init: vi.fn(), captureException: vi.fn() };
    return { S, loader: vi.fn(async () => S) };
  };

  test('does not even download Sentry without a DSN or outside production', async () => {
    const { loader } = fakeSentry();
    expect(await initMonitoring({ prod: true, dsn: undefined, loader })).toBe(false);
    expect(await initMonitoring({ prod: false, dsn: 'https://k@o0.ingest.sentry.io/1', loader })).toBe(false);
    expect(loader).not.toHaveBeenCalled();
  });

  test('initialises with release, no PII, scrubbing hooks and no breadcrumbs', async () => {
    const { S, loader } = fakeSentry();
    expect(await initMonitoring({ prod: true, dsn: 'https://k@o0.ingest.sentry.io/1', release: 'restoqr-web@1.2.3', loader })).toBe(true);
    const cfg = S.init.mock.calls[0][0];
    expect(cfg).toMatchObject({ dsn: 'https://k@o0.ingest.sentry.io/1', release: 'restoqr-web@1.2.3', sendDefaultPii: false, beforeSend: scrubEvent });
    expect(cfg.beforeBreadcrumb({ category: 'fetch' })).toBeNull();
    const names = ['Breadcrumbs', 'HttpContext', 'GlobalHandlers'].map((name) => ({ name }));
    expect(cfg.integrations(names).map((i) => i.name)).toEqual(['GlobalHandlers']);
  });

  test('captureException forwards to Sentry with scrubbed context; errors raised while loading are queued, not lost', async () => {
    const { S } = fakeSentry();
    let release;
    const loader = () => new Promise((resolve) => (release = () => resolve(S)));
    const started = initMonitoring({ prod: true, dsn: 'https://k@o0.ingest.sentry.io/1', loader });
    const early = new Error('early');
    captureException(early, { pin: '1234', where: 'boundary' }); // before the chunk arrives
    release();
    await started;
    expect(S.captureException).toHaveBeenCalledWith(early, { extra: { pin: '[redacted]', where: 'boundary' } });
    const later = new Error('later');
    captureException(later);
    expect(S.captureException).toHaveBeenLastCalledWith(later, undefined);
  });

  test('a failing Sentry download never throws into the app', async () => {
    const loader = vi.fn().mockRejectedValue(new Error('blocked'));
    await expect(initMonitoring({ prod: true, dsn: 'https://k@o0.ingest.sentry.io/1', loader })).resolves.toBe(false);
  });

  test('a custom sink still works (tests, other reporters)', () => {
    const sink = vi.fn();
    setMonitoringSink(sink);
    const e = new Error('x');
    captureException(e, { a: 1 });
    expect(sink).toHaveBeenCalledWith(e, { a: 1 });
  });
});
