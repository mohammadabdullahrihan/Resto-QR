import { MenuItem, MAX_ITEM_PRICE } from '../../models/MenuItem.js';
import { Category } from '../../models/Category.js';
import { Order } from '../../models/Order.js';
import { AuditLog } from '../../models/AuditLog.js';
import { destroyAsset } from '../../config/cloudinary.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { emitMenuUpdated } from './menu.events.js';

const invalid = (path, message) => badRequest('Validation failed', 'VALIDATION_ERROR', [{ path, message }]);

const priceView = (i) => ({ price: i.price, variants: i.variants.map((v) => ({ name: v.name, priceDelta: v.priceDelta })) });
const snap = (i) => ({
  categoryId: String(i.categoryId),
  nameBn: i.nameBn,
  nameEn: i.nameEn ?? null,
  descriptionBn: i.descriptionBn ?? null,
  image: i.image?.publicId ?? null,
  isAvailable: i.isAvailable,
  isActive: i.isActive,
  prepTimeMin: i.prepTimeMin ?? null,
  stockQty: i.stockQty ?? null,
  tags: [...(i.tags ?? [])],
  allergens: [...(i.allergens ?? [])],
  sortOrder: i.sortOrder,
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const record = (req, action, item, before, after) =>
  AuditLog.create({ restaurantId: req.user.restaurantId, actorId: req.user.id, action, entity: 'menuItem', entityId: item._id, before, after, ip: req.ip });

async function assertCategory(categoryId) {
  if (!(await Category.exists({ _id: categoryId }))) throw notFound();
}

/** Uploads are signed under restoqr/{restaurantId}/menu/, so a saved image must live there. */
function assertImage(req, image) {
  // The part after the folder must be a plain file name: no `/`, `..` or dots, so the id cannot climb into another folder.
  if (image && !new RegExp(`^restoqr/${req.user.restaurantId}/menu/[A-Za-z0-9_-]{1,100}$`).test(image.publicId)) {
    throw invalid('image.publicId', "must be one of this restaurant's menu uploads");
  }
}

/** base + delta must stay a valid price; variant names must be distinct. */
function assertVariants(price, variants = []) {
  const seen = new Set();
  variants.forEach((v, i) => {
    const key = v.name.toLowerCase();
    if (seen.has(key)) throw invalid(`variants.${i}.name`, 'duplicate variant name');
    seen.add(key);
    const total = price + v.priceDelta;
    if (total < 1 || total > MAX_ITEM_PRICE) throw invalid(`variants.${i}.priceDelta`, 'resulting price must be between ৳0.01 and ৳100,000');
  });
}

const variantDocs = (variants = []) => variants.map(({ id, ...v }) => ({ ...(id && { _id: id }), ...v }));

/** Items referenced by an order can only be hidden, never deleted. */
const referencedByOrders = (itemId) => Order.exists({ 'items.menuItemId': itemId });

export function listItems({ categoryId, active, available }) {
  return MenuItem.find({
    ...(categoryId && { categoryId }),
    ...(active && { isActive: active === 'true' }),
    ...(available && { isAvailable: available === 'true' }),
  }).sort({ categoryId: 1, sortOrder: 1, _id: 1 });
}

export async function getItem(id) {
  const item = await MenuItem.findById(id);
  if (!item) throw notFound();
  return item;
}

export async function createItem(req, input) {
  await assertCategory(input.categoryId);
  assertImage(req, input.image);
  assertVariants(input.price, input.variants);
  const last = await MenuItem.findOne({ categoryId: input.categoryId }).sort({ sortOrder: -1 }).select('sortOrder');
  const item = await MenuItem.create({ ...input, variants: variantDocs(input.variants), sortOrder: (last?.sortOrder ?? -1) + 1 });
  await record(req, 'menu.item.create', item, undefined, { ...snap(item), ...priceView(item) });
  emitMenuUpdated(req.user.restaurantId, { itemId: String(item._id) });
  return item;
}

export async function updateItem(req, id, input) {
  const item = await getItem(id);
  if (input.categoryId && String(input.categoryId) !== String(item.categoryId)) await assertCategory(input.categoryId);
  assertImage(req, input.image);

  const beforeSnap = snap(item);
  const beforePrice = priceView(item);
  const oldImage = item.image?.publicId;

  const { variants, image, ...scalar } = input;
  const wasOut = item.stockQty === 0;
  Object.assign(item, scalar);
  // A count that reaches 0 sells the dish out; a restock of a dish that ran out puts it back (unless the owner said otherwise in the same request).
  if (scalar.stockQty === 0 && scalar.isAvailable === undefined) item.isAvailable = false;
  if (wasOut && scalar.stockQty > 0 && scalar.isAvailable === undefined) item.isAvailable = true;
  if (variants !== undefined) item.variants = variantDocs(variants);
  if (image !== undefined) item.image = image ?? undefined;
  assertVariants(item.price, item.variants);
  await item.save();

  const afterSnap = snap(item);
  const afterPrice = priceView(item);
  if (!same(beforeSnap, afterSnap)) await record(req, 'menu.item.update', item, beforeSnap, afterSnap);
  if (!same(beforePrice, afterPrice)) await record(req, 'menu.item.price_change', item, beforePrice, afterPrice);

  if (oldImage && oldImage !== item.image?.publicId) await destroyAsset(oldImage);
  emitMenuUpdated(req.user.restaurantId, { itemId: String(item._id) });
  return item;
}

/** The instant "sold out" switch. Tiny payload so every device updates within the 2 s target. */
export async function setAvailability(req, id, isAvailable) {
  const item = await getItem(id);
  if (item.isAvailable !== isAvailable) {
    item.isAvailable = isAvailable;
    await item.save();
    await record(req, 'menu.item.update', item, { isAvailable: !isAvailable }, { isAvailable });
  }
  emitMenuUpdated(req.user.restaurantId, { itemId: String(item._id), isAvailable });
  return item;
}

/** Hard delete when nothing references the item; otherwise hide it (`isActive:false`). */
export async function deleteItem(req, id) {
  const item = await getItem(id);
  const soft = !!(await referencedByOrders(item._id));
  if (soft) {
    item.isActive = false;
    await item.save();
  } else {
    await item.deleteOne();
    await destroyAsset(item.image?.publicId);
  }
  await record(req, 'menu.item.delete', item, { ...snap(item), ...priceView(item) }, { soft });
  emitMenuUpdated(req.user.restaurantId, { itemId: String(item._id) });
  return { soft };
}
