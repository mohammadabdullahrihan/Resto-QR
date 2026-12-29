// Browser storage for the customer, kept in one place so the rules are visible:
//  - the table session token (4 h JWT) goes in sessionStorage, NEVER localStorage (it is a credential);
//  - the menu cache and "my last order" are not secrets and live in localStorage so a reload offline still works;
//  - the cart is in stores/cartStore.js.
// Every call is wrapped: private mode / full storage must never break ordering.

const read = (store, key) => {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
};
const write = (store, key, value) => {
  try {
    store.setItem(key, value);
  } catch {
    /* storage unavailable or full: continue without it */
  }
};
const drop = (store, key) => {
  try {
    store.removeItem(key);
  } catch {
    /* ignore */
  }
};

// The takeaway link's visitor id (D98): a random id that only lets this phone read and cancel its own takeaway orders (no money, no personal data), so
// it may outlive the tab, unlike the session token itself. It is sent back on the next visit and the server puts it into the new token.
const visitorKey = (slug, qr) => `rq.visitor.${slug}.${qr}`;
export const getVisitor = (slug, qr) => read(localStorage, visitorKey(slug, qr));
export const setVisitor = (slug, qr, id) => write(localStorage, visitorKey(slug, qr), id);

const tokenKey = (slug, qr) => `rq.table.${slug}.${qr}`;
export const getSessionToken = (slug, qr) => read(sessionStorage, tokenKey(slug, qr));
export const setSessionToken = (slug, qr, token) => write(sessionStorage, tokenKey(slug, qr), token);
export const clearSessionToken = (slug, qr) => drop(sessionStorage, tokenKey(slug, qr));

// Small JSON copy of the last entry response (restaurant, table, menu): shown when the phone is offline.
const menuKey = (slug, qr) => `rq.menu.${slug}.${qr}`;
export function readMenuCache(slug, qr) {
  const raw = read(localStorage, menuKey(slug, qr));
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    return data?.restaurant && data?.table && data?.menu ? data : null;
  } catch {
    return null;
  }
}
export const writeMenuCache = (slug, qr, entry) => write(localStorage, menuKey(slug, qr), JSON.stringify(entry));
export const clearMenuCache = (slug, qr) => drop(localStorage, menuKey(slug, qr));

// The id of the order this phone placed last at this table, so the menu can link back to its tracking page.
const lastOrderKey = (tableId) => `rq.lastOrder.${tableId}`;
export const getLastOrderId = (tableId) => read(localStorage, lastOrderKey(tableId));
export const setLastOrderId = (tableId, id) => write(localStorage, lastOrderKey(tableId), id);
export const clearLastOrderId = (tableId) => drop(localStorage, lastOrderKey(tableId));
