// Socket event names: the realtime contract (backend src/sockets/events.js, docs/04 §6). Keep in step.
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
