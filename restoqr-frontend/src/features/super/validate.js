// Client-side mirror of restoqr-backend/src/modules/super/super.validation.js (the server stays the authority).
export const SLUG_RE = /^[a-z0-9-]{3,60}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERCENT_RE = /^\d{1,3}(\.\d{1,2})?$/;

/** "Ruchi Ghar 2" → "ruchi-ghar-2". Bangla-only names give '' (the owner types the code). */
export const slugify = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');

/** '' counts as 0, like the server default. Returns a number, or null when invalid. */
export function parsePercent(text) {
  const s = String(text ?? '').trim();
  if (s === '') return 0;
  if (!PERCENT_RE.test(s)) return null;
  const n = Number(s);
  return n >= 0 && n <= 100 ? n : null;
}

/** → { fieldPath: i18nKey } (empty object = valid). Paths match the API body ('owner.email'). */
export function validateRestaurant(f) {
  const errors = {};
  if (!f.name.trim()) errors.name = 'super.create.nameRequired';
  if (!SLUG_RE.test(f.slug.trim().toLowerCase())) errors.slug = 'super.create.slugInvalid';
  if (parsePercent(f.vatPercent) === null) errors.vatPercent = 'super.create.percentInvalid';
  if (parsePercent(f.serviceChargePercent) === null) errors.serviceChargePercent = 'super.create.percentInvalid';
  if (!f.ownerName.trim()) errors['owner.name'] = 'super.create.nameRequired';
  if (!EMAIL_RE.test(f.ownerEmail.trim())) errors['owner.email'] = 'super.create.emailInvalid';
  return errors;
}

/** Form state → the POST /super/restaurants body (optional fields left out when empty). */
export function toBody(f) {
  return {
    name: f.name.trim(),
    slug: f.slug.trim().toLowerCase(),
    plan: f.plan,
    vatPercent: parsePercent(f.vatPercent),
    serviceChargePercent: parsePercent(f.serviceChargePercent),
    ...(f.phone.trim() && { phone: f.phone.trim() }),
    ...(f.address.trim() && { address: f.address.trim() }),
    owner: { name: f.ownerName.trim(), email: f.ownerEmail.trim().toLowerCase() },
  };
}

/** The "add an outlet" dialog (D71): name and code are required, phone and address are optional. → { fieldPath: i18nKey }. */
export function validateOutlet(f) {
  const errors = {};
  if (!f.name.trim()) errors.name = 'super.create.nameRequired';
  if (!SLUG_RE.test(f.slug.trim().toLowerCase())) errors.slug = 'super.create.slugInvalid';
  return errors;
}

/** Form state → the POST /super/restaurants/:id/outlets body (optional fields left out when empty). */
export function outletBody(f) {
  return {
    name: f.name.trim(),
    slug: f.slug.trim().toLowerCase(),
    ...(f.phone.trim() && { phone: f.phone.trim() }),
    ...(f.address.trim() && { address: f.address.trim() }),
  };
}
