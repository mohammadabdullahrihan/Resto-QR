import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

// Shared facts of the public site (docs/02 §4.0).

// The one configuration: VITE_CONTACT_PHONE, digits with the country code. Unset or malformed: no phone/WhatsApp buttons.
const PHONE = String(import.meta.env.VITE_CONTACT_PHONE ?? '').replace(/[\s+-]/g, '');
export const CONTACT = /^\d{8,15}$/.test(PHONE) ? PHONE : null;

/** The pages, in the order of the header and footer: [route, page key]. The key names `marketing.nav.<key>` and `marketing.meta.<key>`. */
export const PAGES = [
  ['/', 'home'],
  ['/features', 'features'],
  ['/how-it-works', 'how'],
  ['/pricing', 'pricing'],
  ['/about', 'about'],
  ['/contact', 'contact'],
];

/**
 * The legal pages, linked from the footer only (not the header): [route, key]. `marketing.footer.<key>` is the link, `marketing.meta.<key>` the tab.
 * The first two are RestoQR's own (restaurant owners and staff); the last two are for a restaurant's guests who order from a table QR (D73).
 */
export const LEGAL = [
  ['/privacy', 'privacy'],
  ['/terms', 'terms'],
  ['/guest-privacy', 'guestPrivacy'],
  ['/guest-terms', 'guestTerms'],
];

/**
 * The site's own address, no trailing slash: VITE_PUBLIC_APP_URL when it is a real https address, else the address the page was opened on
 * (so canonical and share links are never a localhost placeholder in production, and never empty).
 */
export function siteOrigin() {
  const set = String(import.meta.env.VITE_PUBLIC_APP_URL ?? '').trim();
  try {
    const u = new URL(set);
    if (u.protocol === 'https:' && u.hostname.includes('.') && !/your[-_ ]?domain|example\.|placeholder/i.test(set)) return u.origin;
  } catch {
    /* fall through */
  }
  return window.location.origin;
}

/** Finds or makes one <head> element, sets its attributes, and returns an undo that puts it back as it was. */
function upsert(selector, tag, attrs) {
  let el = document.head.querySelector(selector);
  const created = !el;
  if (!el) {
    el = document.createElement(tag);
    document.head.appendChild(el);
  }
  const before = Object.fromEntries(Object.keys(attrs).map((k) => [k, el.getAttribute(k)]));
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return () => {
    if (created) el.remove();
    else for (const [k, v] of Object.entries(before)) (v === null ? el.removeAttribute(k) : el.setAttribute(k, v));
  };
}

/**
 * Sets what a search engine and a share preview read for this page: the tab title, the description, the canonical address, and the
 * Open Graph / Twitter card tags (strings `marketing.meta.<key>`). The previous values are put back when the page goes.
 */
export function usePageMeta(key) {
  const { t, i18n } = useTranslation();
  const { pathname } = useLocation();
  useEffect(() => {
    const title = t(`marketing.meta.${key}.title`);
    const description = t(`marketing.meta.${key}.description`);
    const origin = siteOrigin();
    const url = `${origin}${pathname === '/' ? '/' : pathname.replace(/\/$/, '')}`;
    const previousTitle = document.title;
    document.title = title;
    const undo = [
      upsert('meta[name="description"]', 'meta', { name: 'description', content: description }),
      upsert('link[rel="canonical"]', 'link', { rel: 'canonical', href: url }),
      upsert('meta[property="og:title"]', 'meta', { property: 'og:title', content: title }),
      upsert('meta[property="og:description"]', 'meta', { property: 'og:description', content: description }),
      upsert('meta[property="og:url"]', 'meta', { property: 'og:url', content: url }),
      upsert('meta[property="og:site_name"]', 'meta', { property: 'og:site_name', content: 'RestoQR' }),
      upsert('meta[property="og:locale"]', 'meta', { property: 'og:locale', content: i18n.language === 'en' ? 'en_US' : 'bn_BD' }),
      upsert('meta[property="og:image"]', 'meta', { property: 'og:image', content: `${origin}/og.png` }),
      upsert('meta[name="twitter:card"]', 'meta', { name: 'twitter:card', content: 'summary_large_image' }),
      upsert('meta[name="twitter:title"]', 'meta', { name: 'twitter:title', content: title }),
      upsert('meta[name="twitter:description"]', 'meta', { name: 'twitter:description', content: description }),
      upsert('meta[name="twitter:image"]', 'meta', { name: 'twitter:image', content: `${origin}/og.png` }),
    ];
    return () => {
      document.title = previousTitle;
      undo.forEach((fn) => fn());
    };
  }, [t, i18n.language, key, pathname]);
}

/** Puts one JSON-LD block (structured data for search engines) in <head> while the page is shown. `data` null = nothing. */
export function useJsonLd(id, data) {
  const text = data ? JSON.stringify(data) : '';
  useEffect(() => {
    if (!text) return undefined;
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.dataset.seo = id;
    el.textContent = text;
    document.head.appendChild(el);
    return () => el.remove();
  }, [id, text]);
}

export const STEPS = ['s1', 's2', 's3', 's4'];
export const ROLES = ['customer', 'waiter', 'kitchen', 'cashier', 'owner'];

/** A round dish photo (CC0 crops of dev-assets/sample-dishes, see CREDITS.md there). They illustrate the sample screens, not a customer's food. */
export const photo = (name) => `/brand/dishes/${name}.webp`;

// Four of the photos are 320x320 squares (made for round plates); the rest are 800x600. The attributes keep the layout from shifting.
const SQUARE = new Set(['fried-hilsa', 'gulab-jamun', 'kacchi-biryani', 'mango-lassi', 'prawn-malaikari']);
export const photoSize = (name) => (SQUARE.has(name) ? { width: 320, height: 320 } : { width: 800, height: 600 });
