// The realtime contract (docs/04_TRD.md §6). Event names and room names live ONLY here.
export const EVENTS = Object.freeze({
  ORDER_NEW: 'order:new',
  ORDER_CONFIRMED: 'order:confirmed',
  ORDER_REJECTED: 'order:rejected',
  ORDER_STATUS: 'order:status',
  CALL_NEW: 'call:new',
  CALL_HANDLED: 'call:handled',
  MENU_UPDATED: 'menu:updated',
  SETTINGS_UPDATED: 'settings:updated',
});

// Rooms are always namespaced by restaurant (`r:{restaurantId}:{room}`) in sockets/index.js.
export const ROOMS = Object.freeze({
  WAITERS: 'waiters',
  KITCHEN: 'kitchen',
  ALL: 'all',
  table: (tableId) => `table:${tableId}`,
});
