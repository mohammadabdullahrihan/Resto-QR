import request from 'supertest';
import { createApp } from '../src/app.js';
import { listRoutes } from '../src/utils/routeTable.js';
import { startDb, stopDb, clearDb, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD, bearer } from './helpers.js';
import { seedWorld, tokensOf } from './apiWorld.js';
import { BODY, GHOST } from './sampleBodies.js';

// P4-02: the authorization matrix. Who may call what is written down ONCE below, by hand, from docs/01_PRD.md §4
// and docs/05_Schema.md §3.1 (+ the endpoint contract in docs/02_AppFlow.md). It is then checked two ways:
//   1. against the route table of the running app (a route that is not here, or listed here but gone, fails), and
//   2. against real behaviour: every route × every role. Denied ⇒ 403. Allowed ⇒ the request gets past the
//      auth layer (anything but 401/403). Anonymous, table and garbage tokens ⇒ 401 on every staff route.
// Requests use ids that do not exist, so an allowed role ends in 404/400 and no data is changed.
const app = createApp();
let tokens;
let guest;

const ROLES = ['owner', 'manager', 'cashier', 'waiter', 'kitchen', 'superadmin'];
const R5 = ['owner', 'manager', 'cashier', 'waiter', 'kitchen']; // any restaurant staff
const OM = ['owner', 'manager'];
const OMC = ['owner', 'manager', 'cashier'];
const OMK = ['owner', 'manager', 'kitchen'];
const OMW = ['owner', 'manager', 'waiter'];
const OWNER = ['owner'];

// METHOD path → roles allowed. `—` columns in the PRD matrix are simply absent here.
const SPEC = {
  'GET /audit': OM,
  'GET /calls': ['owner', 'manager', 'waiter', 'cashier'],
  'GET /push/config': R5, // staff phones that want alerts (D96): every restaurant role
  'POST /push/subscribe': R5,
  'DELETE /push/subscribe': R5,
  'GET /feedback': OM, // guests' ratings: owner and manager only (D94)
  'GET /feedback/summary': OM,
  'PATCH /calls/:id/handle': ['owner', 'manager', 'waiter', 'cashier'], // 02 §2.5: the cashier sees and clears "bill please"
  'GET /kitchen/orders': ['owner', 'manager', 'kitchen'],
  'PATCH /kitchen/orders/:id/items/:itemId': ['owner', 'manager', 'kitchen'],
  'GET /menu/categories': R5,
  'POST /menu/categories': OM,
  'PUT /menu/categories/order': OM,
  'PATCH /menu/categories/:id': OM,
  'DELETE /menu/categories/:id': OM,
  'GET /menu/items': R5,
  'POST /menu/items': OM,
  'GET /menu/items/:id': R5,
  'PATCH /menu/items/:id': OM,
  'DELETE /menu/items/:id': OM,
  'PATCH /menu/items/:id/availability': OMK,
  'GET /orders': R5,
  'POST /orders': OMW,
  'GET /orders/:id': R5,
  'PATCH /orders/:id/cancel': OMW,
  'PATCH /orders/:id/confirm': OMW,
  'PATCH /orders/:id/reject': OMW,
  'PATCH /orders/:id/status': ['owner', 'manager', 'waiter', 'kitchen'], // per transition in the service (below)
  'POST /payments': OMC,
  'GET /refunds': OMC,
  'POST /refunds': OMC,
  'GET /refunds/approvers': OMC,
  'PATCH /refunds/:id/approve': OMC, // the cashier submits an approver's PIN decision; the approver is checked inside
  'PATCH /refunds/:id/deny': OMC,
  'GET /reports/sales': OM,
  'GET /reports/top-items': OM,
  'GET /restaurant': R5,
  'PATCH /restaurant': OWNER,
  'GET /sessions': ['owner', 'manager', 'cashier', 'waiter'],
  'GET /sessions/:id': ['owner', 'manager', 'cashier', 'waiter'],
  'POST /sessions/:id/bill': OMC,
  'POST /sessions/:id/close': OM,
  'GET /outlets': OWNER,
  'POST /outlets/switch': OWNER,
  'GET /outlets/overview': OWNER,
  'GET /outlets/report': OWNER,
  'POST /outlets/copy-menu': OWNER,
  'GET /subscription': OWNER,
  'POST /subscription/payments': OWNER,
  'GET /tables': R5,
  'POST /tables': OM,
  'GET /tables/:id': R5,
  'PATCH /tables/:id': OM,
  'DELETE /tables/:id': OM,
  'POST /tables/:id/rotate-qr': OM,
  'POST /uploads/sign': OM,
  'GET /users': OM,
  'POST /users': OWNER,
  'GET /users/:id': OM,
  'PATCH /users/:id': OWNER,
  'POST /users/:id/deactivate': OWNER,
  'POST /users/:id/reactivate': OWNER,
  'POST /users/:id/reset-pin': OWNER,
  'GET /super/restaurants': ['superadmin'],
  'POST /super/restaurants': ['superadmin'],
  'POST /super/restaurants/:id/outlets': ['superadmin'],
  'GET /super/restaurants/idle': ['superadmin'],
  'GET /super/restaurants/:id': ['superadmin'],
  'GET /super/restaurants/:id/view/overview': ['superadmin'],
  'GET /super/restaurants/:id/view/menu': ['superadmin'],
  'GET /super/restaurants/:id/view/tables': ['superadmin'],
  'GET /super/restaurants/:id/view/staff': ['superadmin'],
  'GET /super/restaurants/:id/view/refunds': ['superadmin'],
  'GET /super/restaurants/:id/view/reports/sales': ['superadmin'],
  'GET /super/restaurants/:id/view/reports/top-items': ['superadmin'],
  'GET /super/restaurants/:id/view/audit': ['superadmin'],
  'DELETE /super/restaurants/:id': ['superadmin'],
  'PATCH /super/restaurants/:id/suspend': ['superadmin'],
  'PATCH /super/restaurants/:id/unsuspend': ['superadmin'],
  'GET /super/inquiries': ['superadmin'],
  'PATCH /super/inquiries/:id': ['superadmin'],
  'GET /super/subscription-payments': ['superadmin'],
  'POST /super/subscription-payments/:id/confirm': ['superadmin'],
  'POST /super/subscription-payments/:id/reject': ['superadmin'],
  'GET /super/offer': ['superadmin'],
  'PUT /super/offer': ['superadmin'],
  'DELETE /super/offer': ['superadmin'],
};

// Routes where the route-level list is wider than the matrix because the service decides per request.
const SERVICE_DECIDES = new Set(['PATCH /orders/:id/status']);

beforeAll(async () => {
  await startDb();
  await clearDb();
  const world = await seedWorld(app, 'alpha');
  await makeSuperadmin();
  tokens = { ...tokensOf(world), superadmin: (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token };
  guest = world.guestToken;
}, 120_000);
afterAll(stopDb);

const routes = listRoutes(app).map((r) => ({ ...r, path: r.path.replace(/^\/api\/v1/, '') }));
const protectedRoutes = routes.filter((r) => (r.auth === 'staff') && !r.path.startsWith('/auth'));
const keyOf = (r) => `${r.method} ${r.path}`;
const concrete = (path) => path.replace(/:\w+/g, GHOST);

const send = (method, path, token, body) => {
  const r = request(app)[method.toLowerCase()](`/api/v1${concrete(path)}`);
  if (token) r.set(bearer(token));
  return body === undefined ? r : r.send(body);
};

describe('the matrix and the route table agree', () => {
  test('every protected route is in the matrix, and every matrix row is a real route', () => {
    const real = protectedRoutes.map(keyOf).sort();
    expect(real).toEqual(Object.keys(SPEC).sort());
  });

  test('the role list each route declares equals the matrix (except where the service decides)', () => {
    for (const r of protectedRoutes) {
      if (SERVICE_DECIDES.has(keyOf(r))) continue;
      expect([keyOf(r), [...(r.roles ?? [])].sort()]).toEqual([keyOf(r), [...SPEC[keyOf(r)]].sort()]);
    }
  });

  test('the status route is narrower per transition than its route-level list: a cashier is refused every move', async () => {
    for (const status of ['preparing', 'ready', 'served']) {
      const res = await send('PATCH', '/orders/:id/status', tokens.cashier, { status });
      expect(res.status).toBe(403);
    }
  });
});

describe('every protected route × every role', () => {
  const cases = Object.entries(SPEC).flatMap(([key, allowed]) => ROLES.map((role) => [key, role, allowed.includes(role)]));

  test.each(cases)('%s as %s → %s', async (key, role, allowed) => {
    const [method, path] = key.split(' ');
    const res = await send(method, path, tokens[role], BODY[key]?.(role));
    if (allowed) {
      expect([401, 403]).not.toContain(res.status); // past the role check: it ends in 404/400/200 on its own merits
    } else {
      expect(res.status).toBe(403);
      expect(res.body.error?.code).toMatch(/FORBIDDEN|ROLE/);
    }
  });
});

describe('no valid staff token', () => {
  const cases = Object.keys(SPEC).map((key) => [key]);

  test.each(cases)('%s without a token → 401', async (key) => {
    const [method, path] = key.split(' ');
    expect((await send(method, path, null, BODY[key]?.('owner'))).status).toBe(401);
  });

  test.each(cases)('%s with a customer’s table token → 401', async (key) => {
    const [method, path] = key.split(' ');
    expect((await send(method, path, guest, BODY[key]?.('owner'))).status).toBe(401);
  });

  test.each(cases)('%s with a garbage token → 401', async (key) => {
    const [method, path] = key.split(' ');
    const res = await send(method, path, 'not.a.jwt', BODY[key]?.('owner'));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_INVALID');
  });
});

describe('customer routes only accept a table token', () => {
  const tableRoutes = routes.filter((r) => r.auth === 'table');

  test('there are customer routes to test', () => {
    expect(tableRoutes.map(keyOf).sort()).toEqual(['GET /public/orders/:id', 'POST /public/calls', 'POST /public/orders', 'POST /public/orders/:id/cancel', 'POST /public/orders/:id/feedback']);
  });

  test.each(['GET /public/orders/:id', 'POST /public/calls', 'POST /public/orders', 'POST /public/orders/:id/cancel', 'POST /public/orders/:id/feedback'].map((k) => [k]))('%s', async (key) => {
    const [method, path] = key.split(' ');
    const body = method === 'POST' ? { type: 'waiter' } : undefined;
    expect((await send(method, path, null, body)).status).toBe(401); // nothing
    for (const role of ROLES) expect((await send(method, path, tokens[role], body)).status).toBe(401); // no staff token works as a customer
    expect((await send(method, path, 'not.a.jwt', body)).status).toBe(401);
  });
});

describe('what stays public', () => {
  test('exactly these routes need no token', () => {
    const open = routes.filter((r) => r.auth === 'none').map(keyOf).sort();
    expect(open).toEqual(
      ['GET /', 'GET /auth/google/config', 'GET /health', 'GET /public/r/:slug/t/:qrToken', 'POST /auth/google', 'POST /auth/google/register', 'POST /public/contact', 'POST /public/chat/start', 'POST /public/chat/message', 'GET /public/offer', 'POST /auth/2fa/verify', 'POST /auth/login', 'POST /auth/logout', 'POST /auth/pin-login', 'POST /auth/refresh'].sort(),
    );
  });
});
