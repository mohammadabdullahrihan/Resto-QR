// Shared test data for the waiter screens (shapes follow restoqr-backend/src/models/dto.js).

export const iso = (msAgo = 0) => new Date(Date.now() - msAgo).toISOString();

export const line = (over = {}) => ({
  id: 'i1',
  menuItemId: 'm1',
  name: 'বিরিয়ানি',
  variant: null,
  unitPrice: 25000,
  qty: 2,
  note: null,
  lineTotal: 50000,
  status: 'pending',
  ...over,
});

export const order = (over = {}) => ({
  id: 'o1',
  orderNo: 7,
  tableId: 't1',
  sessionId: 's1',
  source: 'qr',
  status: 'placed',
  items: [line()],
  subtotal: 50000,
  vat: 2500,
  serviceCharge: 5000,
  discount: 0,
  total: 57500,
  vatPercent: 5,
  serviceChargePercent: 10,
  tableNote: null,
  placedAt: iso(10_000),
  rejectionReasonCode: null,
  rejectionNote: null,
  ...over,
});

export const tables = [
  { id: 't1', label: '5', section: 'হল', capacity: 4, isActive: true },
  { id: 't2', label: '6', section: 'হল', capacity: 4, isActive: true },
  { id: 't3', label: 'ছাদ-১', section: null, capacity: 2, isActive: true },
];

export const menuItem = (over = {}) => ({
  id: 'm1',
  categoryId: 'c1',
  nameBn: 'বিরিয়ানি',
  nameEn: 'Biryani',
  price: 25000,
  variants: [],
  isAvailable: true,
  isActive: true,
  ...over,
});

export const menu = {
  categories: [{ id: 'c1', nameBn: 'ভাত', isActive: true }],
  items: [
    menuItem(),
    menuItem({ id: 'm2', nameBn: 'কোক', nameEn: 'Coke', price: 4000 }),
    menuItem({ id: 'm3', nameBn: 'লাচ্ছি', price: 8000, variants: [{ id: 'v1', name: 'বড়', priceDelta: 2000 }, { id: 'v2', name: 'ছোট', priceDelta: 0 }] }),
    menuItem({ id: 'm4', nameBn: 'কাবাব', price: 12000, isAvailable: false }),
  ],
};

export const menuRoutes = {
  'GET /menu/categories': { items: menu.categories },
  'GET /menu/items': { items: menu.items },
  'GET /tables': { items: tables },
  'GET /restaurant': { restaurant: { vatPercent: 5, serviceChargePercent: 10 } },
};

/** A socket stand-in: `socket.trigger('order:new', payload)` calls the handlers a screen registered. */
export function makeSocket() {
  const handlers = new Map();
  return {
    on: (e, f) => handlers.set(e, [...(handlers.get(e) ?? []), f]),
    off: (e, f) => handlers.set(e, (handlers.get(e) ?? []).filter((x) => x !== f)),
    trigger: (e, p) => (handlers.get(e) ?? []).forEach((f) => f(p)),
    connect() {},
    disconnect() {},
  };
}

export function setOnline(value) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}
