import { parseSignedTaka, parseTaka, takaInput } from '../src/features/admin/catalog/taka.js';
import { blankForm, formFromItem, parseTags, toPayload, validateItem } from '../src/features/admin/catalog/itemForm.js';
import { checkFile, thumbnailUrl } from '../src/features/admin/catalog/upload.js';
import { tableQrUrl } from '../src/features/admin/catalog/qr.js';

const t = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);

describe('taka <-> paisa', () => {
  test.each([
    ['120', 12000],
    ['120.5', 12050],
    ['0.1', 10],
    ['1,200.50', 120050],
    ['১২০.৫০', 12050], // Bangla digits are accepted
    ['19.99', 1999],
  ])('%s -> %i', (text, paisa) => expect(parseTaka(text)).toBe(paisa));

  test.each(['', 'abc', '1.234', '-5', '12.', '1e3'])('rejects %j', (text) => expect(parseTaka(text)).toBeNull());

  test('signed amounts', () => {
    expect(parseSignedTaka('-10')).toBe(-1000);
    expect(parseSignedTaka('+20.5')).toBe(2050);
    expect(parseSignedTaka('−5')).toBe(-500);
    expect(parseSignedTaka('x')).toBeNull();
  });

  test('takaInput round-trips', () => {
    expect(takaInput(12000)).toBe('120');
    expect(takaInput(12050)).toBe('120.50');
    expect(takaInput(-500)).toBe('-5');
    expect(parseTaka(takaInput(1999))).toBe(1999);
  });
});

describe('item form', () => {
  const valid = { ...blankForm('c1'), nameBn: 'বিরিয়ানি', price: '250' };

  test('valid form has no errors and the payload is integer paisa', () => {
    expect(validateItem(valid, t)).toEqual({});
    const body = toPayload({ ...valid, tags: 'spicy, spicy, hot', variants: [{ key: 'k', name: 'হাফ', delta: '-50' }] }, { initial: valid, isNew: true });
    expect(body).toMatchObject({ categoryId: 'c1', nameBn: 'বিরিয়ানি', price: 25000, tags: ['spicy', 'hot'], variants: [{ name: 'হাফ', priceDelta: -5000 }] });
    expect(body).not.toHaveProperty('image');
    expect(body).not.toHaveProperty('nameEn');
  });

  test('allergens round-trip: the form reads them from the item and the payload sends them', () => {
    expect(blankForm('c1').allergens).toEqual([]);
    expect(formFromItem({ id: 'i', categoryId: 'c1', nameBn: 'x', price: 100, isAvailable: true, isActive: true, allergens: ['milk', 'egg'] }).allergens).toEqual(['milk', 'egg']);
    expect(formFromItem({ id: 'i', categoryId: 'c1', nameBn: 'x', price: 100, isAvailable: true, isActive: true }).allergens).toEqual([]); // an older item without the field
    expect(toPayload({ ...valid, allergens: ['nuts'] }, { initial: valid, isNew: true }).allergens).toEqual(['nuts']);
    expect(toPayload(valid, { initial: valid, isNew: false }).allergens).toEqual([]); // clearing them on edit is sent, not left out
  });

  test('stock: blank means not counted; digits in either script count; a bad number is caught; clearing an existing dish sends null', () => {
    expect(blankForm('c1').stockQty).toBe('');
    expect(formFromItem({ id: 'i', categoryId: 'c1', nameBn: 'x', price: 100, isAvailable: true, isActive: true, stockQty: 12 }).stockQty).toBe('12');
    expect(formFromItem({ id: 'i', categoryId: 'c1', nameBn: 'x', price: 100, isAvailable: true, isActive: true }).stockQty).toBe('');
    expect(toPayload(valid, { initial: valid, isNew: true })).not.toHaveProperty('stockQty'); // new and blank: say nothing
    expect(toPayload({ ...valid, stockQty: '১২' }, { initial: valid, isNew: true }).stockQty).toBe(12);
    expect(toPayload({ ...valid, stockQty: '0' }, { initial: valid, isNew: true }).stockQty).toBe(0); // zero is a real count, not blank
    expect(toPayload(valid, { initial: valid, isNew: false }).stockQty).toBeNull();
    for (const bad of ['-1', '1.5', 'abc', '10000']) expect(validateItem({ ...valid, stockQty: bad }, t)).toHaveProperty('stockQty');
    expect(validateItem({ ...valid, stockQty: '' }, t)).toEqual({});
    expect(validateItem({ ...valid, stockQty: '9999' }, t)).toEqual({});
  });

  test('catches the bad fields', () => {
    const e = validateItem({ ...valid, nameBn: ' ', price: '0', categoryId: '', prepTimeMin: '999', variants: [{ key: 'a', name: '', delta: 'x' }] }, t);
    expect(Object.keys(e).sort()).toEqual(['categoryId', 'nameBn', 'prepTimeMin', 'price', 'variants.0.delta', 'variants.0.name']);
  });

  test('a variant may not push the price to zero or below', () => {
    const e = validateItem({ ...valid, price: '10', variants: [{ key: 'a', name: 'x', delta: '-10' }] }, t);
    expect(e['variants.0.delta']).toBeDefined();
  });

  test('duplicate variant names are refused', () => {
    const e = validateItem({ ...valid, variants: [{ key: 'a', name: 'Full', delta: '0' }, { key: 'b', name: 'full', delta: '5' }] }, t);
    expect(e['variants.1.name']).toBeDefined();
  });

  test('image is sent only when it changed; removing sends null on edit', () => {
    const item = { id: 'i1', categoryId: 'c1', nameBn: 'x', nameEn: null, descriptionBn: null, price: 1000, image: { publicId: 'p1', url: 'https://res.cloudinary.com/a', width: 10, height: 10, version: null }, variants: [], isAvailable: true, isActive: true, prepTimeMin: null, tags: [] };
    const initial = formFromItem(item);
    expect(toPayload(initial, { initial, isNew: false })).not.toHaveProperty('image');
    expect(toPayload({ ...initial, image: null }, { initial, isNew: false }).image).toBeNull();
    const replaced = toPayload({ ...initial, image: { publicId: 'p2', url: 'https://res.cloudinary.com/b', width: 5, height: 5, version: 3 } }, { initial, isNew: false });
    expect(replaced.image).toEqual({ publicId: 'p2', url: 'https://res.cloudinary.com/b', width: 5, height: 5, version: 3 });
  });

  test('parseTags', () => expect(parseTags('a, b ,,a')).toEqual(['a', 'b']));
});

describe('upload + qr helpers', () => {
  test('checkFile limits type and size', () => {
    expect(checkFile({ type: 'image/gif', size: 10 })).toBe('TYPE');
    expect(checkFile({ type: 'image/png', size: 30 * 1024 * 1024 })).toBe('TOO_BIG');
    expect(checkFile({ type: 'image/webp', size: 1000 })).toBeNull();
  });

  test('thumbnailUrl inserts a transform only for Cloudinary delivery urls', () => {
    expect(thumbnailUrl('https://res.cloudinary.com/c/image/upload/v1/a.jpg', 64)).toBe('https://res.cloudinary.com/c/image/upload/c_fill,w_64,h_64,f_auto,q_auto/v1/a.jpg');
    expect(thumbnailUrl('https://x.test/a.jpg')).toBe('https://x.test/a.jpg');
  });

  test('QR url is {origin}/r/{slug}/t/{token}', () => {
    expect(tableQrUrl('demo', 'abc_DEF-1', 'https://app.example.com')).toBe('https://app.example.com/r/demo/t/abc_DEF-1');
  });
});
