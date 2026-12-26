import { useEffect } from 'react';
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

/** The legal pages, linked from the footer only (not the header): [route, key]. `marketing.footer.<key>` is the link, `marketing.meta.<key>` the tab. */
export const LEGAL = [
  ['/privacy', 'privacy'],
  ['/terms', 'terms'],
];

/** Sets the tab title and the meta description for this page (strings `marketing.meta.<key>`), and puts the old ones back when the page goes. */
export function usePageMeta(key) {
  const { t } = useTranslation();
  useEffect(() => {
    const previousTitle = document.title;
    let tag = document.head.querySelector('meta[name="description"]');
    const created = !tag;
    if (!tag) {
      tag = document.createElement('meta');
      tag.setAttribute('name', 'description');
      document.head.appendChild(tag);
    }
    const previousDescription = tag.getAttribute('content');
    document.title = t(`marketing.meta.${key}.title`);
    tag.setAttribute('content', t(`marketing.meta.${key}.description`));
    return () => {
      document.title = previousTitle;
      if (created) tag.remove();
      else if (previousDescription !== null) tag.setAttribute('content', previousDescription);
    };
  }, [t, key]);
}

export const STEPS = ['s1', 's2', 's3', 's4'];
export const ROLES = ['customer', 'waiter', 'kitchen', 'cashier', 'owner'];

/** A round dish photo (CC0 crops of dev-assets/sample-dishes, see CREDITS.md there). They illustrate the sample screens, not a customer's food. */
export const photo = (name) => `/brand/dishes/${name}.webp`;

// Four of the photos are 320x320 squares (made for round plates); the rest are 800x600. The attributes keep the layout from shifting.
const SQUARE = new Set(['fried-hilsa', 'gulab-jamun', 'kacchi-biryani', 'mango-lassi', 'prawn-malaikari']);
export const photoSize = (name) => (SQUARE.has(name) ? { width: 320, height: 320 } : { width: 800, height: 600 });
