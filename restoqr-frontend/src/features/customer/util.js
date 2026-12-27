import { useEffect, useSyncExternalStore } from 'react';
import { computeTotals } from '../../lib/pricing.js';

export { localName } from '../../lib/format.js';

/** `lang` for text that fell back to Bangla inside an English UI (so a screen reader switches voice); undefined when it already matches. */
export const nameLang = (obj, lng) => (lng === 'en' && !obj.nameEn ? 'bn' : undefined);

/** The description: the API only stores Bangla (descriptionBn), so an English UI shows it as-is, marked lang="bn". */
export const localDescription = (obj) => obj.descriptionBn || null;
export const descriptionLang = (lng) => (lng === 'en' ? 'bn' : undefined);

/** Cloudinary delivery transform for a 4:3 thumbnail; any other host is used as given. */
export function thumbUrl(url, width = 400, height = 300) {
  if (!url?.includes('res.cloudinary.com') || !url.includes('/image/upload/')) return url;
  return url.replace('/image/upload/', `/image/upload/c_fill,w_${width},h_${height},f_auto,q_auto/`);
}

/** onLoad/onError of a photo inside a `photo-wait` frame: marks it loaded, so the skeleton goes and the picture fades in (index.css). */
export const onPhoto = (e) => {
  e.currentTarget.dataset.loaded = '1';
};

const subscribe = (cb) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};
/** navigator.onLine as a hook. (lib/syncQueue has one too, but it pulls Dexie into the customer bundle.) */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

export const uuid = () =>
  globalThis.crypto?.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r % 4) + 8).toString(16);
  });

/** Menu index: itemId -> item (with its category id). */
export function indexMenu(categories) {
  const byId = new Map();
  for (const c of categories) for (const item of c.items) byId.set(item.id, { ...item, categoryId: c.id });
  return byId;
}

/** What a cart line is worth right now, or null when the item/variant is gone or sold out. */
export function resolveLine(line, byId) {
  const item = byId.get(line.menuItemId);
  if (!item) return { line, item: null, variant: null, unitPrice: null, problem: 'gone' };
  const variant = line.variantId ? item.variants.find((v) => v.id === line.variantId) ?? null : null;
  if (line.variantId && !variant) return { line, item, variant: null, unitPrice: null, problem: 'gone' };
  const unitPrice = item.price + (variant?.priceDelta ?? 0);
  return { line, item, variant, unitPrice: unitPrice >= 1 ? unitPrice : null, problem: item.isAvailable ? null : 'soldOut' };
}

/** Display estimate through lib/pricing (the server's answer replaces it after the order is placed). */
export function estimate(resolved, restaurant) {
  const priced = resolved.filter((r) => r.unitPrice !== null && !r.problem).map((r) => ({ unitPrice: r.unitPrice, qty: r.line.qty }));
  if (!priced.length) return null;
  try {
    return computeTotals(priced, restaurant.vatPercent, restaurant.serviceChargePercent);
  } catch {
    return null;
  }
}

/** The tab / history / screen-reader name of the page: "<page> · <restaurant>", or just the restaurant on the menu. Put back on leaving. */
export function usePageTitle(page, restaurantName) {
  useEffect(() => {
    const before = document.title;
    document.title = page ? `${page} · ${restaurantName}` : restaurantName;
    return () => {
      document.title = before;
    };
  }, [page, restaurantName]);
}
