import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { listRoutes, buildApiDocs } from '../src/utils/routeTable.js';

const app = createApp();
const routes = listRoutes(app);
const key = (r) => `${r.method} ${r.path}`;
const docsPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/api.md');

// The ONLY routes that may be called without any token. Adding a route here is a security decision.
const PUBLIC = [
  'GET /', // the status page shown when a person opens the API address (owner request, D35)
  'GET /api/v1/health',
  'POST /api/v1/auth/login',
  'POST /api/v1/auth/pin-login',
  'POST /api/v1/auth/2fa/verify', // public by design: the 5-minute challenge token from the password step is its credential
  'POST /api/v1/auth/refresh',
  'POST /api/v1/auth/logout',
  'GET /api/v1/auth/google/config', // public web values for the Google popup (D54), never a secret
  'POST /api/v1/auth/google', // the Firebase ID token and the Turnstile token are its credential (D54)
  'POST /api/v1/auth/google/register', // the same, to open a restaurant (D54)
  'GET /api/v1/public/r/:slug/t/:qrToken',
  'GET /api/v1/public/offer', // the running launch offer for the price page and the countdown (D63): public figures and the server clock, no ids, no audit data
  'POST /api/v1/public/contact', // the website's contact form (D43): rate limited, honeypot, stores a message for the super admin
  'POST /api/v1/public/chat/start', // the website's chat (D79): rate limited, honeypot, stores a lead for the super admin, hands back a signed chat token
  'POST /api/v1/public/chat/message', // the chat token is its credential; rate limited per token and per address; no personal data reaches the model
];
// Authenticated routes that deliberately have no role list: any signed-in staff member (own account).
const ANY_SIGNED_IN = ['GET /api/v1/auth/me', 'POST /api/v1/auth/change-password'];

describe('docs/api.md', () => {
  test('is in sync with the route table (regenerate with `npm run docs:api` in restoqr-backend)', () => {
    expect(fs.existsSync(docsPath)).toBe(true);
    expect(fs.readFileSync(docsPath, 'utf8')).toBe(buildApiDocs(app));
  });

  test('lists every route exactly once, under /api/v1', () => {
    const text = fs.readFileSync(docsPath, 'utf8');
    expect(new Set(routes.map(key)).size).toBe(routes.length);
    for (const r of routes) {
      expect(r.path === '/' || r.path.startsWith('/api/v1/')).toBe(true); // '/' is the status page
      expect(text).toContain(`| ${r.method} | \`${r.path}\` |`);
    }
    expect(routes.length).toBeGreaterThan(60);
  });
});

describe('every route has an access rule', () => {
  test('only the allow-listed routes are public', () => {
    expect(routes.filter((r) => r.auth === 'none').map(key).sort()).toEqual([...PUBLIC].sort());
  });

  test('every other route authenticates, and says which roles may call it', () => {
    for (const r of routes.filter((x) => x.auth !== 'none')) {
      if (r.auth === 'table') {
        expect(r.path.startsWith('/api/v1/public/')).toBe(true); // table tokens only ever open the customer API
        continue;
      }
      if (ANY_SIGNED_IN.includes(key(r))) continue;
      expect([key(r), Array.isArray(r.roles) && r.roles.length > 0]).toEqual([key(r), true]);
    }
  });

  test('platform routes are superadmin-only and nothing else can reach them', () => {
    const platform = routes.filter((r) => r.path.startsWith('/api/v1/super'));
    expect(platform.length).toBeGreaterThan(0);
    for (const r of platform) expect([key(r), r.roles]).toEqual([key(r), ['superadmin']]);
    // The only superadmin-only routes outside /super are the 2FA enrolment pair (a limited session reaches them).
    const ENROL = ['POST /api/v1/auth/2fa/enroll', 'POST /api/v1/auth/2fa/activate'];
    expect(routes.filter((r) => ENROL.includes(key(r))).map((r) => r.roles)).toEqual([['superadmin'], ['superadmin']]);
    for (const r of routes.filter((x) => !x.path.startsWith('/api/v1/super') && !ENROL.includes(key(x)))) expect([key(r), r.roles ?? []]).not.toEqual([key(r), expect.arrayContaining(['superadmin'])]);
  });

  test('money and audit routes are limited to the roles the matrix gives them', () => {
    const rolesOf = (m, p) => routes.find((r) => r.method === m && r.path === p)?.roles;
    expect(rolesOf('POST', '/api/v1/payments')).toEqual(['owner', 'manager', 'cashier']);
    expect(rolesOf('POST', '/api/v1/refunds')).toEqual(['owner', 'manager', 'cashier']);
    expect(rolesOf('PATCH', '/api/v1/refunds/:id/approve')).toEqual(['owner', 'manager', 'cashier']);
    expect(rolesOf('GET', '/api/v1/reports/sales')).toEqual(['owner', 'manager']);
    expect(rolesOf('GET', '/api/v1/audit')).toEqual(['owner', 'manager']);
    expect(rolesOf('POST', '/api/v1/sessions/:id/bill')).toEqual(['owner', 'manager', 'cashier']);
    expect(rolesOf('PATCH', '/api/v1/restaurant')).toEqual(['owner']);
  });
});

describe('the introspection itself', () => {
  test('a router mounted through mount() reports its prefix, nested too', () => {
    expect(routes.some((r) => r.path === '/api/v1/menu/items/:id/availability')).toBe(true); // nested: /menu + /items
    expect(routes.some((r) => r.path === '/api/v1/public/orders/:id/cancel')).toBe(true);
  });

  test('request schemas and limiters are picked up from the middleware', () => {
    const pay = routes.find((r) => r.method === 'POST' && r.path === '/api/v1/payments');
    expect(pay.body).toBeTruthy();
    const text = buildApiDocs(app);
    expect(text).toContain('idempotencyKey');
    expect(text).toMatch(/approve\/deny: 10 failures/);
  });
});
