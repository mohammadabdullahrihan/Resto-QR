// What the first-run guide remembers (docs/02 A12, D77): whether the owner closed it, and whether they ticked "QR sheet printed" (the one step the
// app cannot see). It lives on this device only, per user and restaurant, under `restoqr.guide.<userId>.<restaurantId>`. Nothing is sent to the server.
// A tiny external store, so the dashboard card, the "next step" bar, the sidebar and the guide page (all in one tab) stay in step, and so do other tabs.

const PREFIX = 'restoqr.guide.';
const DEFAULT = Object.freeze({ dismissed: false, qrPrinted: false });

export const guideKey = (userId, restaurantId) => `${PREFIX}${userId}.${restaurantId ?? 'none'}`;

const listeners = new Set();
const parsed = new Map(); // raw text -> its parsed object, so an unchanged value is the very same object (useSyncExternalStore needs that)
const memory = new Map(); // where the value lives when localStorage is not available (private mode): until the tab closes

function readRaw(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

function writeRaw(key, raw) {
  try {
    localStorage.setItem(key, raw);
  } catch {
    memory.set(key, raw);
  }
}

/** The stored state, always an object `{ dismissed, qrPrinted }` (booleans). A missing or damaged value reads as the defaults. */
export function readGuide(key) {
  const raw = readRaw(key);
  if (raw === null) return DEFAULT;
  if (!parsed.has(raw)) {
    let value = DEFAULT;
    try {
      const data = JSON.parse(raw);
      value = { dismissed: data?.dismissed === true, qrPrinted: data?.qrPrinted === true };
    } catch {
      /* damaged text: start again */
    }
    parsed.set(raw, value);
  }
  return parsed.get(raw);
}

export function writeGuide(key, patch) {
  writeRaw(key, JSON.stringify({ ...readGuide(key), ...patch }));
  listeners.forEach((fn) => fn());
}

export function subscribeGuide(fn) {
  listeners.add(fn);
  const onStorage = (e) => {
    if (e.key === null || e.key.startsWith(PREFIX)) fn();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
}

export const GUIDE_DEFAULT = DEFAULT;
