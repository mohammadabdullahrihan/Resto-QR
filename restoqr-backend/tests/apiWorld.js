import crypto from 'node:crypto';
import request from 'supertest';
import { makeWorld, bearer } from './helpers.js';

/**
 * A restaurant that has lived through a whole evening, built only through the real API: every id a cross-tenant,
 * authorization or abuse test needs ("tenant A's order", "tenant A's payment", ...). Shared by the Phase 4 suites.
 *
 * Names carry the slug so a leaked row is recognisable in a response body: `<slug>-SECRET-menu`, `...-table`.
 */
export async function seedWorld(app, slug) {
  const w = await makeWorld(request, app, slug);
  const call = (token, method, path, body) => {
    const r = request(app)[method](`/api/v1${path}`);
    if (token) r.set(bearer(token));
    return body === undefined ? r : r.send(body);
  };
  const ok = (res, status, what) => {
    if (res.status !== status) throw new Error(`seedWorld(${slug}): ${what} → ${res.status} ${JSON.stringify(res.body)}`);
    return res.body;
  };

  const category = ok(await call(w.owner.token, 'post', '/menu/categories', { nameBn: `${slug}-SECRET-cat` }), 201, 'category').category;
  const item = ok(
    await call(w.owner.token, 'post', '/menu/items', { categoryId: category.id, nameBn: `${slug}-SECRET-menu`, price: 12000, variants: [{ name: 'বড়', priceDelta: 3000 }] }),
    201,
    'item',
  ).item;
  const table = ok(await call(w.owner.token, 'post', '/tables', { label: `${slug}-SECRET-table` }), 201, 'table').table;

  const entry = ok(await request(app).get(`/api/v1/public/r/${slug}/t/${table.qrToken}`), 200, 'QR entry');
  const guestToken = entry.sessionToken;

  const placed = ok(await call(guestToken, 'post', '/public/orders', { clientOrderId: crypto.randomUUID(), items: [{ menuItemId: item.id, qty: 2 }], tableNote: `${slug}-SECRET-note` }), 201, 'place order').order;
  ok(await call(w.waiter.token, 'patch', `/orders/${placed.id}/confirm`, {}), 200, 'confirm');
  const mine = ok(await call(w.kitchen.token, 'get', `/orders/${placed.id}`), 200, 'read order').order;
  const lineId = mine.items[0].id;
  for (const status of ['preparing', 'ready']) ok(await call(w.kitchen.token, 'patch', `/kitchen/orders/${placed.id}/items/${lineId}`, { status }), 200, `kitchen ${status}`);
  ok(await call(w.waiter.token, 'patch', `/orders/${placed.id}/status`, { status: 'served' }), 200, 'serve');

  const sessions = ok(await call(w.cashier.token, 'get', '/sessions'), 200, 'sessions').items;
  const sessionId = sessions[0].id;
  ok(await call(w.cashier.token, 'post', `/sessions/${sessionId}/bill`), 200, 'bill');
  const payment = ok(
    await call(w.cashier.token, 'post', '/payments', { sessionId, orderIds: [placed.id], method: 'cash', tendered: 100000, idempotencyKey: crypto.randomUUID() }),
    201,
    'pay',
  ).payment;
  const refund = ok(await call(w.cashier.token, 'post', '/refunds', { paymentId: payment.id, orderId: placed.id, amount: 1000, reasonCode: 'quality_issue' }), 201, 'refund').refund;

  // A second, still-open order and a call, so "open" collections have something in them too.
  const entry2 = ok(await request(app).get(`/api/v1/public/r/${slug}/t/${table.qrToken}`), 200, 'QR entry (2)');
  const open = ok(await call(entry2.sessionToken, 'post', '/public/orders', { clientOrderId: crypto.randomUUID(), items: [{ menuItemId: item.id, qty: 1 }] }), 201, 'second order').order;
  const callRow = ok(await call(entry2.sessionToken, 'post', '/public/calls', { type: 'waiter' }), 201, 'call').call;

  return {
    ...w,
    slug,
    call,
    ids: {
      categoryId: category.id,
      itemId: item.id,
      tableId: table.id,
      qrToken: table.qrToken,
      orderId: placed.id,
      openOrderId: open.id,
      lineId,
      sessionId,
      paymentId: payment.id,
      refundId: refund.id,
      callId: callRow.id,
      userId: w.waiter.id,
      managerId: w.manager.id,
    },
    guestToken,
    openGuestToken: entry2.sessionToken,
  };
}

/** Every role's token of a seeded world, in the order the role matrix lists them. */
export const tokensOf = (w) => ({ owner: w.owner.token, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token });
