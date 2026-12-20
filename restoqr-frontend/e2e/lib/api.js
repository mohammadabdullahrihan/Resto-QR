// Fast set-up through the real HTTP API (the same one the apps use), for specs whose subject is a LATER step: e.g. the
// bKash spec needs two served tables, but what it tests is the cashier's payment screen. Never used for the step under test.
import { DEMO } from './actors.js';

const BASE = `http://127.0.0.1:${process.env.E2E_WEB_PORT || 47173}/api/v1`;

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(data.error ?? data)}`);
  return data;
}

export const pinToken = async (role) => (await call('POST', '/auth/pin-login', { body: { restaurantSlug: DEMO.slug, pin: DEMO.pins[role] } })).accessToken;
export const emailToken = async (role) => (await call('POST', '/auth/login', { body: { email: `${role}@demo.test`, password: DEMO.password } })).accessToken;

/** A confirmed order for a table: the waiter takes it. `lines` = [[Bangla dish name, qty], ...]. Returns the staff order. */
export async function waiterOrder(tableLabel, lines) {
  const token = await pinToken('waiter');
  const [{ items: tables }, { items: dishes }] = await Promise.all([call('GET', '/tables', { token }), call('GET', '/menu/items', { token })]);
  const table = tables.find((t) => t.label === String(tableLabel));
  const items = lines.map(([name, qty]) => {
    const dish = dishes.find((d) => d.nameBn === name);
    if (!table || !dish) throw new Error(`e2e set-up: unknown table "${tableLabel}" or dish "${name}"`);
    return { menuItemId: dish.id, qty };
  });
  const { order } = await call('POST', '/orders', { token, body: { clientOrderId: crypto.randomUUID(), tableId: table.id, items } });
  return order;
}

/** Walk a confirmed order through the kitchen and the waiter to `served`, as the people would. */
export async function serve(order) {
  const kitchen = await pinToken('kitchen');
  await call('PATCH', `/orders/${order.id}/status`, { token: kitchen, body: { status: 'preparing' } });
  await call('PATCH', `/orders/${order.id}/status`, { token: kitchen, body: { status: 'ready' } });
  await call('PATCH', `/orders/${order.id}/status`, { token: await pinToken('waiter'), body: { status: 'served' } });
}

/** An order that is served and waiting for the bill. */
export async function servedOrder(tableLabel, lines) {
  const order = await waiterOrder(tableLabel, lines);
  await serve(order);
  return order;
}
