import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD, bearer } from './helpers.js';
import { dhakaDate } from '../src/utils/time.js';
import { computeTotals } from '../src/utils/pricing.js';

// One restaurant, one evening, through the real API only: the scenario the MVP is built for.
// (docs/06_Plan.md P2-22.) If this passes, QR → waiter → kitchen → serve → pay → refund → report works.
const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const call = (token, method, path, body) => {
  const r = request(app)[method](`/api/v1${path}`);
  if (token) r.set(bearer(token));
  return r.send(body);
};

test('onboard → menu & tables → customer orders → waiter edits & confirms → kitchen cooks → waiter serves → cashier bills & takes cash → manager approves a refund → the report adds up', async () => {
  // ---- 1. The platform onboards a restaurant -------------------------------------------------
  await makeSuperadmin();
  const sup = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
  const onboard = await call(sup, 'post', '/super/restaurants', {
    name: 'গোল্ডেন প্লেট',
    slug: 'golden',
    vatPercent: 5,
    serviceChargePercent: 10,
    owner: { name: 'মালিক', email: 'owner@golden.test' },
  });
  expect(onboard.status).toBe(201);

  // The owner signs in with the one-time password and must replace it before doing anything else.
  const first = await loginAs(request, app, 'owner@golden.test', onboard.body.temporaryPassword);
  expect((await call(first.token, 'get', '/menu/items')).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
  const changed = await call(first.token, 'post', '/auth/change-password', { currentPassword: onboard.body.temporaryPassword, newPassword: 'owner-new-password-1' });
  expect(changed.status).toBe(200);
  const owner = changed.body.accessToken;

  // ---- 2. The owner sets the place up --------------------------------------------------------
  const staff = async (role, extra = {}) => {
    const email = `${role}@golden.test`;
    const created = await call(owner, 'post', '/users', { name: role, role, ...extra, ...(extra.pin ? {} : { email }) });
    expect(created.status).toBe(201);
    if (extra.pin && role !== 'manager') {
      return { id: created.body.user.id, token: (await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'golden', pin: extra.pin })).body.accessToken };
    }
    const login = await loginAs(request, app, email, created.body.temporaryPassword);
    const done = await call(login.token, 'post', '/auth/change-password', { currentPassword: created.body.temporaryPassword, newPassword: 'staff-new-password-1' });
    return { id: created.body.user.id, token: done.body.accessToken };
  };
  const waiter = await staff('waiter', { pin: '1111' });
  const kitchen = await staff('kitchen', { pin: '2222' });
  const cashier = await staff('cashier');
  const manager = await staff('manager', { email: 'manager@golden.test', pin: '333333' }); // an approval PIN (six digits for a new approval PIN), not a login PIN

  const cat = (await call(owner, 'post', '/menu/categories', { nameBn: 'ভাত ও খিচুড়ি' })).body.category;
  const khichuri = (await call(owner, 'post', '/menu/items', { categoryId: cat.id, nameBn: 'ভুনা খিচুড়ি', price: 18000, variants: [{ name: 'বড়', priceDelta: 5000 }] })).body.item;
  const borhani = (await call(owner, 'post', '/menu/items', { categoryId: cat.id, nameBn: 'বোরহানি', price: 6000 })).body.item;
  const table = (await call(owner, 'post', '/tables', { label: '৫' })).body.table;
  expect(table.qrToken).toBeTruthy();

  // ---- 3. A customer scans the QR and orders -------------------------------------------------
  const entry = await call(null, 'get', `/public/r/golden/t/${table.qrToken}`);
  expect(entry.status).toBe(200);
  expect(entry.body.menu.categories[0].items.map((i) => i.nameBn).sort()).toEqual(['বোরহানি', 'ভুনা খিচুড়ি'].sort());
  const guest = entry.body.sessionToken;
  const variantId = khichuri.variants[0].id;
  const placed = await call(guest, 'post', '/public/orders', { clientOrderId: crypto.randomUUID(), items: [{ menuItemId: khichuri.id, variantId, qty: 2, note: 'ঝাল কম' }] });
  expect(placed.status).toBe(201);
  expect(placed.body.order).toMatchObject({ status: 'placed', total: computeTotals([{ unitPrice: 23000, qty: 2 }], 5, 10).total });
  const orderId = placed.body.order.id;

  // ---- 4. The waiter sees it, fixes it (one portion, plus two borhani) and confirms ----------
  const inbox = await call(waiter.token, 'get', '/orders?status=placed');
  expect(inbox.body.items.map((o) => o.id)).toEqual([orderId]);
  const kitchenBefore = await call(kitchen.token, 'get', '/kitchen/orders');
  expect(kitchenBefore.body.items).toEqual([]); // nothing reaches the kitchen before a waiter confirms
  const confirmed = await call(waiter.token, 'patch', `/orders/${orderId}/confirm`, {
    items: [
      { menuItemId: khichuri.id, variantId, qty: 1, note: 'ঝাল কম' },
      { menuItemId: borhani.id, qty: 2 },
    ],
  });
  expect(confirmed.status).toBe(200);
  // 23 000 + 2 × 6 000 = 35 000; VAT 5 % = 1 750; service 10 % = 3 500; total 40 250 (all paisa).
  expect(confirmed.body.order).toMatchObject({ status: 'confirmed', subtotal: 35000, vat: 1750, serviceCharge: 3500, total: 40250 });

  // ---- 5. The kitchen cooks it ---------------------------------------------------------------
  const queue = await call(kitchen.token, 'get', '/kitchen/orders');
  expect(queue.body.items).toHaveLength(1);
  expect(JSON.stringify(queue.body)).not.toMatch(/total|price|vat/i); // the kitchen never sees money
  for (const item of queue.body.items[0].items) {
    for (const st of ['preparing', 'ready']) expect((await call(kitchen.token, 'patch', `/kitchen/orders/${orderId}/items/${item.id}`, { status: st })).status).toBe(200);
  }
  expect((await call(kitchen.token, 'get', `/orders/${orderId}`)).body.order.status).toBe('ready');

  // ---- 6. The waiter serves; the customer watches it happen ----------------------------------
  expect((await call(waiter.token, 'patch', `/orders/${orderId}/status`, { status: 'served' })).status).toBe(200);
  expect((await call(guest, 'get', `/public/orders/${orderId}`)).body.order.status).toBe('served');

  // ---- 7. The cashier bills and takes cash ---------------------------------------------------
  const open = await call(cashier.token, 'get', '/sessions');
  expect(open.body.items).toHaveLength(1);
  expect(open.body.items[0]).toMatchObject({ tableLabel: '৫', orderCount: 1, runningTotal: 40250 });
  const sessionId = open.body.items[0].id;
  const bill = await call(cashier.token, 'post', `/sessions/${sessionId}/bill`);
  expect(bill.body.bill).toMatchObject({ subtotal: 35000, vat: 1750, serviceCharge: 3500, total: 40250 });

  const pay = { sessionId, orderIds: [orderId], method: 'cash', tendered: 50000, idempotencyKey: crypto.randomUUID() };
  const paid = await call(cashier.token, 'post', '/payments', pay);
  expect(paid.status).toBe(201);
  expect(paid.body.payment).toMatchObject({ amount: 40250, tendered: 50000, change: 9750, receivedBy: cashier.id });
  expect(paid.body.session.status).toBe('closed');
  expect((await call(cashier.token, 'post', '/payments', pay)).status).toBe(200); // a double tap changes nothing
  expect((await call(guest, 'get', `/public/orders/${orderId}`)).body.order.status).toBe('paid');
  expect((await call(cashier.token, 'get', '/sessions')).body.items).toEqual([]);

  // ---- 8. A refund: the cashier asks, the manager approves with their PIN --------------------
  const refund = await call(cashier.token, 'post', '/refunds', { paymentId: paid.body.payment.id, orderId, amount: 5000, reasonCode: 'quality_issue' });
  expect(refund.status).toBe(201);
  expect((await call(cashier.token, 'patch', `/refunds/${refund.body.refund.id}/approve`, { approverId: manager.id, pin: '9999' })).status).toBe(401);
  const approved = await call(cashier.token, 'patch', `/refunds/${refund.body.refund.id}/approve`, { approverId: manager.id, pin: '333333' });
  expect(approved.status).toBe(200);
  expect(approved.body.refund).toMatchObject({ status: 'approved', decidedBy: manager.id, decidedVia: cashier.id, requestedBy: cashier.id });

  // ---- 9. The books agree with everything above ----------------------------------------------
  const today = dhakaDate();
  const sales = (await call(manager.token, 'get', `/reports/sales?from=${today}&to=${today}`)).body;
  expect(sales).toMatchObject({ orders: 1, payments: 1, subtotal: 35000, vat: 1750, serviceCharge: 3500, gross: 40250, refunds: 5000, refundCount: 1, net: 35250 });
  expect(sales.byDay).toEqual([expect.objectContaining({ date: today, gross: 40250, refunds: 5000, net: 35250 })]);
  const top = (await call(owner, 'get', `/reports/top-items?from=${today}&to=${today}`)).body.items;
  expect(top.map((i) => [i.name, i.qty, i.revenue])).toEqual([['বোরহানি', 2, 12000], ['ভুনা খিচুড়ি', 1, 23000]]);

  const actions = (await call(owner, 'get', '/audit?limit=100')).body.items.map((a) => a.action);
  for (const a of ['user.create', 'auth.password_change', 'menu.item.create', 'table.create', 'order.edit', 'payment.create', 'refund.request', 'refund.approve']) expect(actions).toContain(a);
  expect(actions).not.toContain('restaurant.create'); // that row belongs to the platform, not to this restaurant's trail
  const decided = (await call(owner, 'get', '/audit?action=refund.approve')).body.items[0];
  expect(decided).toMatchObject({ actorId: manager.id, actorName: 'manager', after: { decidedBy: manager.id, decidedVia: cashier.id } });

  // And the cashier cannot read the books, nor the waiter take money.
  expect((await call(cashier.token, 'get', `/reports/sales?from=${today}`)).status).toBe(403);
  expect((await call(waiter.token, 'post', '/payments', pay)).status).toBe(403);
});
