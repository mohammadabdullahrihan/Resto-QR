import crypto from 'node:crypto';
import request from 'supertest';
import { makeWorld, bearer } from './helpers.js';

/**
 * A small restaurant for the Phase 4 flow tests (state machine, races, sessions, menu history, reports):
 * everything is done through the real API, so each helper is also a check that the happy path works.
 * Prices are chosen so that VAT and service charge land on awkward half-paisa ties.
 */
export const RATES = { vatPercent: 5, serviceChargePercent: 10 };
export const PRICES = { main: 20000, side: 5000, odd: 12345, cheap: 1 };

export async function createFlow(app, slug = 'flow') {
  const w = await makeWorld(request, app, slug);
  const tok = { owner: w.owner.token, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token };
  const call = (token, method, path, body) => {
    const r = request(app)[method](`/api/v1${path}`);
    if (token) r.set(bearer(token));
    return body === undefined ? r : r.send(body);
  };
  const ok = (res, status = 200) => {
    if (res.status !== status) throw new Error(`expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
    return res.body;
  };

  ok(await call(tok.owner, 'patch', '/restaurant', RATES));
  const category = ok(await call(tok.owner, 'post', '/menu/categories', { nameBn: 'ভাত' }), 201).category;
  const items = {};
  for (const [key, price] of Object.entries(PRICES)) {
    items[key] = ok(await call(tok.owner, 'post', '/menu/items', { categoryId: category.id, nameBn: `${key}-item`, price }), 201).item;
  }

  const flow = {
    w,
    slug,
    tok,
    items,
    category,
    call,
    ok,
    async newTable(label = 't') {
      return ok(await call(tok.owner, 'post', '/tables', { label: `${label}-${crypto.randomUUID().slice(0, 6)}` }), 201).table;
    },
    /** A customer's table token for this table (the QR scan). */
    async guestToken(table) {
      return ok(await request(app).get(`/api/v1/public/r/${slug}/t/${table.qrToken}`)).sessionToken;
    },
    /** A customer places an order; returns the raw response too, so races and replays can look at the status. */
    placeAs: (guest, lines, clientOrderId = crypto.randomUUID()) => request(app).post('/api/v1/public/orders').set(bearer(guest)).send({ clientOrderId, items: lines }),
    async place(table, lines = [{ menuItemId: items.main.id, qty: 2 }]) {
      const guest = await flow.guestToken(table);
      const order = ok(await flow.placeAs(guest, lines), 201).order;
      return { order, guest };
    },
    getOrder: async (id) => ok(await call(tok.owner, 'get', `/orders/${id}`)).order,
    async session(tableId) {
      return ok(await call(tok.cashier, 'get', '/sessions')).items.find((s) => s.tableId === tableId);
    },
    bill: async (sessionId) => ok(await call(tok.cashier, 'post', `/sessions/${sessionId}/bill`)).bill,
    payCash: (sessionId, orderIds, tendered, key = crypto.randomUUID()) =>
      call(tok.cashier, 'post', '/payments', { sessionId, orderIds, method: 'cash', tendered, idempotencyKey: key }),
    /**
     * An order in exactly the given status, reached only by legal steps. Returns what a test needs to poke at it.
     * `served` and `paid` also bill the table; `paid` also takes the cash.
     */
    async orderIn(status, { table, lines } = {}) {
      const t = table ?? (await flow.newTable(status));
      const { order, guest } = await flow.place(t, lines);
      const out = { orderId: order.id, tableId: t.id, table: t, guest, total: order.total, sessionId: null };
      const to = async (next) => ok(await call(next === 'served' ? tok.waiter : tok.kitchen, 'patch', `/orders/${order.id}/status`, { status: next }));
      switch (status) {
        case 'placed':
          break;
        case 'rejected':
          ok(await call(tok.waiter, 'patch', `/orders/${order.id}/reject`, { reasonCode: 'duplicate' }));
          break;
        case 'cancelled':
          ok(await call(tok.waiter, 'patch', `/orders/${order.id}/cancel`, {}));
          break;
        case 'confirmed':
        case 'preparing':
        case 'ready':
        case 'served':
        case 'paid': {
          ok(await call(tok.waiter, 'patch', `/orders/${order.id}/confirm`, {}));
          if (status === 'confirmed') break;
          await to('preparing');
          if (status === 'preparing') break;
          await to('ready');
          if (status === 'ready') break;
          await to('served');
          if (status === 'served') break;
          const s = await flow.session(t.id);
          out.sessionId = s.id;
          await flow.bill(s.id);
          ok(await flow.payCash(s.id, [order.id], order.total), 201);
          break;
        }
        default:
          throw new Error(`unknown status ${status}`);
      }
      out.sessionId ??= (await flow.session(t.id))?.id ?? null; // still open (or never opened) unless the order is paid
      return out;
    },
  };
  return flow;
}
