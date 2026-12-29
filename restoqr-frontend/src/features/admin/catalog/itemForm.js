import { LIMITS } from '../../../lib/pricing.js';
import { formatTaka } from '../../../lib/money.js';
import { parseSignedTaka, parseTaka, takaInput, westernDigits } from './taka.js';

// The item editor's form model, validation and request body. Pure functions, no React: the page only wires them up.
// The rules mirror restoqr-backend/src/modules/menu/items.validation.js (the server stays the authority).

export const MAX_VARIANTS = 10;
export const MAX_TAGS = 8;
const MAX_PRICE = LIMITS.maxUnitPrice;

let counter = 0;
export const newVariantKey = () => `new-${++counter}`;
export const blankVariant = () => ({ key: newVariantKey(), id: undefined, name: '', delta: '' });

export const blankForm = (categoryId = '') => ({
  nameBn: '',
  nameEn: '',
  descriptionBn: '',
  price: '',
  categoryId,
  prepTimeMin: '',
  stockQty: '',
  tags: '',
  allergens: [],
  variants: [],
  isAvailable: true,
  isActive: true,
  image: null,
});

export const formFromItem = (item) => ({
  nameBn: item.nameBn,
  nameEn: item.nameEn ?? '',
  descriptionBn: item.descriptionBn ?? '',
  price: takaInput(item.price),
  categoryId: item.categoryId,
  prepTimeMin: item.prepTimeMin == null ? '' : String(item.prepTimeMin),
  stockQty: item.stockQty == null ? '' : String(item.stockQty),
  tags: (item.tags ?? []).join(', '),
  allergens: item.allergens ?? [],
  variants: (item.variants ?? []).map((v) => ({ key: v.id, id: v.id, name: v.name, delta: takaInput(v.priceDelta) })),
  isAvailable: item.isAvailable,
  isActive: item.isActive,
  image: item.image ?? null,
});

/** "a, b ,,a" -> ["a", "b"] (comma separated, trimmed, no blanks, no repeats). */
export const parseTags = (text) => [...new Set(text.split(/[,،]/).map((s) => s.trim()).filter(Boolean))];

/** How many are left: whole numbers 0-9999, or blank for "not counted". */
const parseStock = (text) => {
  const s = westernDigits(text).trim();
  return /^\d{1,4}$/.test(s) ? Number(s) : null;
};

const parsePrep = (text) => {
  const s = westernDigits(text).trim();
  return /^\d{1,3}$/.test(s) ? Number(s) : null;
};

/** Field -> message (already translated). An empty object means the form is valid. Variant fields are `variants.<i>.name|delta`. */
export function validateItem(form, t) {
  const e = {};
  const err = (key) => t(`catalog.editor.errors.${key}`);

  const nameBn = form.nameBn.trim();
  if (!nameBn) e.nameBn = err('nameRequired');
  else if (nameBn.length > 80) e.nameBn = t('catalog.editor.errors.tooLong', { max: 80 });
  if (form.nameEn.trim().length > 80) e.nameEn = t('catalog.editor.errors.tooLong', { max: 80 });
  if (form.descriptionBn.trim().length > 500) e.descriptionBn = t('catalog.editor.errors.tooLong', { max: 500 });

  const price = parseTaka(form.price);
  if (form.price.trim() === '') e.price = err('priceRequired');
  else if (price === null) e.price = err('priceInvalid');
  else if (price < 1) e.price = err('priceMin');
  else if (price > MAX_PRICE) e.price = err('priceMax');

  if (!form.categoryId) e.categoryId = err('categoryRequired');

  if (form.prepTimeMin.trim() !== '') {
    const prep = parsePrep(form.prepTimeMin);
    if (prep === null || prep > 180) e.prepTimeMin = err('prepInvalid');
  }

  if (form.stockQty.trim() !== '' && parseStock(form.stockQty) === null) e.stockQty = err('stockInvalid');

  const tags = parseTags(form.tags);
  if (tags.length > MAX_TAGS) e.tags = t('catalog.editor.errors.tagsMax', { max: MAX_TAGS });
  else if (tags.some((tag) => tag.length > 20)) e.tags = t('catalog.editor.errors.tagLong', { max: 20 });

  const seen = new Set();
  form.variants.forEach((v, i) => {
    const name = v.name.trim();
    if (!name) e[`variants.${i}.name`] = err('variantNameRequired');
    else if (name.length > 40) e[`variants.${i}.name`] = t('catalog.editor.errors.tooLong', { max: 40 });
    else if (seen.has(name.toLowerCase())) e[`variants.${i}.name`] = err('variantDuplicate');
    seen.add(name.toLowerCase());

    const delta = parseSignedTaka(v.delta === '' ? '0' : v.delta);
    if (delta === null || Math.abs(delta) > MAX_PRICE) e[`variants.${i}.delta`] = err('deltaInvalid');
    else if (price !== null && (price + delta < 1 || price + delta > MAX_PRICE)) e[`variants.${i}.delta`] = err('deltaRange');
  });
  if (form.variants.length > MAX_VARIANTS) e.variants = t('catalog.editor.errors.variantsMax', { max: MAX_VARIANTS });
  return e;
}

/** "৳150" for a variant row, or null while the numbers do not parse. */
export function variantTotal(form, variant) {
  const price = parseTaka(form.price);
  const delta = parseSignedTaka(variant.delta === '' ? '0' : variant.delta);
  if (price === null || delta === null || price + delta < 1 || price + delta > MAX_PRICE) return null;
  return formatTaka(price + delta);
}

const imagePayload = (image) => ({
  publicId: image.publicId,
  url: image.url,
  width: image.width,
  height: image.height,
  ...(Number.isInteger(image.version) && { version: image.version }),
});

/**
 * Request body for POST/PATCH /menu/items. Money goes out as integer paisa. The image is sent only when it changed
 * (a replaced or removed one is destroyed server-side); optional empty text is omitted on create and sent as '' on edit
 * so a field can be cleared.
 */
export function toPayload(form, { initial, isNew }) {
  const body = {
    categoryId: form.categoryId,
    nameBn: form.nameBn.trim(),
    price: parseTaka(form.price),
    variants: form.variants.map((v) => ({ ...(v.id && { id: v.id }), name: v.name.trim(), priceDelta: parseSignedTaka(v.delta === '' ? '0' : v.delta) })),
    tags: parseTags(form.tags),
    allergens: form.allergens,
    isAvailable: form.isAvailable,
  };
  const optionalText = { nameEn: form.nameEn.trim(), descriptionBn: form.descriptionBn.trim() };
  for (const [key, value] of Object.entries(optionalText)) if (value || !isNew) body[key] = value;
  if (form.prepTimeMin.trim() !== '') body.prepTimeMin = parsePrep(form.prepTimeMin);
  if (form.stockQty.trim() !== '') body.stockQty = parseStock(form.stockQty);
  else if (!isNew) body.stockQty = null; // a blank box on an existing dish means "stop counting"
  if (!isNew) body.isActive = form.isActive;

  const imageChanged = (form.image?.publicId ?? null) !== (initial.image?.publicId ?? null);
  if (imageChanged && (form.image || !isNew)) body.image = form.image ? imagePayload(form.image) : null;
  return body;
}

/** The same serialisation for "is it dirty?" comparisons (variant keys are UI-only and ignored). */
export const snapshot = (form) => JSON.stringify({ ...form, image: form.image?.publicId ?? null, variants: form.variants.map(({ key: _key, ...v }) => v) });
