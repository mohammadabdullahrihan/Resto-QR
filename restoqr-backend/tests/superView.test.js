import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, bearer, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD } from './helpers.js';
import { seedWorld, tokensOf } from './apiWorld.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

// D59: the superadmin can look inside any restaurant, read only. Proven here: it shows the right restaurant's data and
// nobody else's, only the superadmin can use it, nothing can be changed through it, and no secret leaves.
const app = createApp();
const view = (id, path = 'overview') => `/api/v1/super/restaurants/${id}/view/${path}`;
const RANGE = 'from=2026-01-01&to=2026-12-31'; // a report range is at most 366 days
const PATHS = ['overview', 'menu', 'tables', 'staff', 'refunds', `reports/sales?${RANGE}`, `reports/top-items?${RANGE}`, 'audit'];

let A;
let B;
let idA;
let idB;
let sup;

beforeAll(async () => {
  await startDb();
  await clearDb();
  A = await seedWorld(app, 'alpha');
  B = await seedWorld(app, 'beta');
  await makeSuperadmin();
  sup = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
  [idA, idB] = await runUnscoped(async () => [
    (await Restaurant.findOne({ slug: 'alpha' }))._id.toString(),
    (await Restaurant.findOne({ slug: 'beta' }))._id.toString(),
  ]);
}, 120_000);
afterAll(stopDb);

describe('superadmin look-inside (D59)', () => {
  it('reads every tab of a restaurant', async () => {
    for (const p of PATHS) {
      const res = await request(app).get(view(idA, p)).set(bearer(sup));
      expect(res.status).toBe(200);
    }
  });

  it('shows only that restaurant\'s rows', async () => {
    const [menuA, menuB] = await Promise.all([request(app).get(view(idA, 'menu')).set(bearer(sup)), request(app).get(view(idB, 'menu')).set(bearer(sup))]);
    const idsA = menuA.body.items.map((i) => i.id);
    const idsB = menuB.body.items.map((i) => i.id);
    expect(idsA).toContain(A.ids.itemId);
    expect(idsA).not.toContain(B.ids.itemId);
    expect(idsB).toContain(B.ids.itemId);
    expect(idsB).not.toContain(A.ids.itemId);

    const tablesA = await request(app).get(view(idA, 'tables')).set(bearer(sup));
    const tableIds = JSON.stringify(tablesA.body);
    expect(tableIds).toContain(A.ids.tableId);
    expect(tableIds).not.toContain(B.ids.tableId);

    const staffA = await request(app).get(view(idA, 'staff')).set(bearer(sup));
    expect(JSON.stringify(staffA.body)).not.toContain(B.owner.id);
  });

  it('is for the superadmin only', async () => {
    const t = tokensOf(A);
    for (const role of ['owner', 'manager', 'cashier', 'waiter', 'kitchen']) {
      const res = await request(app).get(view(idA)).set(bearer(t[role]));
      expect(res.status).toBe(403);
    }
    expect((await request(app).get(view(idA))).status).toBe(401);
  });

  it('cannot change anything, and an unknown restaurant is 404', async () => {
    for (const method of ['post', 'patch', 'put', 'delete']) {
      const res = await request(app)[method](view(idA, 'menu')).set(bearer(sup)).send({});
      expect(res.status).toBe(404);
    }
    expect((await request(app).get(view('000000000000000000000001')).set(bearer(sup))).status).toBe(404);
  });

  it('never returns a QR token, a hash, a PIN or a secret', async () => {
    for (const p of PATHS) {
      const res = await request(app).get(view(idA, p)).set(bearer(sup));
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(A.ids.qrToken);
      // The seeded dish names carry a SECRET marker (a tenant-leak canary), so match secret-looking KEYS, not any text.
      expect(text).not.toMatch(/passwordHash|pinHash|refreshToken|qrToken|"pin"|"[a-z]*secret[a-z]*"\s*:/i);
    }
  });
});
