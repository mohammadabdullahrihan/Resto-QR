import crypto from 'node:crypto';

// A body that is VALID for each route if its ids existed, so a request's outcome comes from authorization or the
// lookup, not from validation. Keyed 'METHOD /path'; the argument is the caller's role where it matters.
// Shared by tests/authz.matrix.test.js (who may call) and tests/authAbuse.test.js (what a hostile body does).
export const GHOST = '000000000000000000000001'; // a well-formed id that belongs to nobody
export const uniq = () => Math.random().toString(36).slice(2, 10);
export const BODY = {
  'POST /menu/categories': () => ({ nameBn: `c-${uniq()}` }),
  'PUT /menu/categories/order': () => ({ ids: [GHOST] }),
  'PATCH /menu/categories/:id': () => ({ nameBn: 'x' }),
  'POST /menu/items': () => ({ categoryId: GHOST, nameBn: 'x', price: 100 }),
  'PATCH /menu/items/:id': () => ({ nameBn: 'x' }),
  'PATCH /menu/items/:id/availability': () => ({ isAvailable: true }),
  'POST /orders': () => ({ clientOrderId: crypto.randomUUID(), tableId: GHOST, items: [{ menuItemId: GHOST, qty: 1 }] }),
  'PATCH /orders/:id/cancel': () => ({ reasonCode: 'other' }),
  'PATCH /orders/:id/confirm': () => ({}),
  'PATCH /orders/:id/reject': () => ({ reasonCode: 'duplicate' }),
  'PATCH /orders/:id/status': (role) => ({ status: role === 'waiter' ? 'served' : 'preparing' }), // each role's own transition
  'PATCH /kitchen/orders/:id/items/:itemId': () => ({ status: 'preparing' }),
  'POST /payments': () => ({ sessionId: GHOST, orderIds: [GHOST], method: 'cash', tendered: 1000, idempotencyKey: crypto.randomUUID() }),
  'POST /refunds': () => ({ paymentId: GHOST, orderId: GHOST, amount: 100, reasonCode: 'quality_issue' }),
  'PATCH /refunds/:id/approve': () => ({ approverId: GHOST, pin: '3333' }),
  'PATCH /refunds/:id/deny': () => ({ approverId: GHOST, pin: '3333' }),
  'PATCH /restaurant': () => ({ name: 'Alpha Renamed' }),
  'POST /tables': () => ({ label: `t-${uniq()}` }),
  'PATCH /tables/:id': () => ({ label: `t-${uniq()}` }),
  'POST /uploads/sign': () => ({ kind: 'menu' }),
  'POST /users': () => ({ name: 'n', role: 'cashier', email: `${uniq()}@x.test` }),
  'PATCH /users/:id': () => ({ name: 'n' }),
  'POST /users/:id/reset-pin': () => ({ pin: '654321' }),
  'POST /outlets/switch': () => ({ restaurantId: GHOST }),
  'POST /outlets/copy-menu': () => ({ fromRestaurantId: GHOST }),
  'POST /super/restaurants/:id/outlets': () => ({ name: 'Branch', slug: `s-${uniq()}` }),
  'DELETE /super/restaurants/:id': () => ({ confirmSlug: 'not-the-code' }),
  'POST /subscription/payments': () => ({ method: 'bkash', trxId: `T${uniq().toUpperCase().padEnd(9, '0')}`, senderNumber: '01712345678' }),
  'POST /super/subscription-payments/:id/reject': () => ({ reason: 'not found in the statement' }),
  'PATCH /super/inquiries/:id': () => ({ status: 'read' }),
  'POST /super/restaurants': () => ({ name: 'N', slug: `s-${uniq()}`, owner: { name: 'O', email: `${uniq()}@x.test` } }),
};
