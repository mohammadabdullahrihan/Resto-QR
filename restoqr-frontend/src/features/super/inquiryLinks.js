import { elapsedSeconds, formatDay } from '../../lib/format.js';

// Links for calling an inquirer. A phone number is typed by a visitor, so it is reduced to digits (and a leading +) before it goes into a URL.

const digits = (phone) => String(phone ?? '').replace(/\D/g, '');

/** `tel:` link. Keeps only digits and a leading plus. */
export const telHref = (phone) => {
  const raw = String(phone ?? '').trim();
  return `tel:${raw.startsWith('+') ? '+' : ''}${digits(raw)}`;
};

/** `https://wa.me/<digits>` with the country code: a Bangladesh number starting 01 becomes 8801…, 00880… and +880… lose their prefix. */
export const whatsappHref = (phone) => {
  let d = digits(phone);
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('01')) d = `88${d}`;
  return `https://wa.me/${d}`;
};

/** The first non-empty line of a message, for the list row. */
export const firstLine = (message) => String(message ?? '').split(/\r?\n/).find((l) => l.trim())?.trim() ?? '';

/** "Just now", "5 minutes ago", "2 hours ago", "3 days ago", and from a week on the date. */
export function agoLabel(t, iso, now) {
  const s = elapsedSeconds(iso, now);
  if (s < 60) return t('super.inquiries.ago.now');
  if (s < 3600) return t('super.inquiries.ago.minutes', { count: Math.floor(s / 60) });
  if (s < 86_400) return t('super.inquiries.ago.hours', { count: Math.floor(s / 3600) });
  if (s < 7 * 86_400) return t('super.inquiries.ago.days', { count: Math.floor(s / 86_400) });
  return formatDay(iso);
}
