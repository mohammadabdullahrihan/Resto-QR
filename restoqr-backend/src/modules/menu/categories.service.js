import mongoose from '../../config/mongoose.js';
import { Category } from '../../models/Category.js';
import { MenuItem } from '../../models/MenuItem.js';
import { AuditLog } from '../../models/AuditLog.js';
import { conflict, notFound } from '../../utils/errors.js';
import { emitMenuUpdated } from './menu.events.js';

const dupName = () => conflict('A category with this name already exists', 'DUPLICATE');
const isDuplicateKey = (e) => e?.code === 11000;

const record = (req, action, c, before, after) =>
  AuditLog.create({ restaurantId: req.user.restaurantId, actorId: req.user.id, action, entity: 'category', entityId: c._id, before, after, ip: req.ip });

const snap = (c) => ({ nameBn: c.nameBn, nameEn: c.nameEn ?? null, isActive: c.isActive, sortOrder: c.sortOrder });

export const listCategories = () => Category.find().sort({ sortOrder: 1, _id: 1 });

export async function getCategory(id) {
  const c = await Category.findById(id);
  if (!c) throw notFound();
  return c;
}

export async function createCategory(req, input) {
  const last = await Category.findOne().sort({ sortOrder: -1 }).select('sortOrder');
  let c;
  try {
    c = await Category.create({ ...input, sortOrder: (last?.sortOrder ?? -1) + 1 });
  } catch (e) {
    if (isDuplicateKey(e)) throw dupName();
    throw e;
  }
  await record(req, 'menu.category.create', c, undefined, snap(c));
  emitMenuUpdated(req.user.restaurantId);
  return c;
}

export async function updateCategory(req, id, input) {
  const c = await getCategory(id);
  const before = snap(c);
  Object.assign(c, input);
  try {
    await c.save();
  } catch (e) {
    if (isDuplicateKey(e)) throw dupName();
    throw e;
  }
  await record(req, 'menu.category.update', c, before, snap(c));
  emitMenuUpdated(req.user.restaurantId);
  return c;
}

/** A category that still has items (active or not) cannot be deleted: deactivate it instead. */
export async function deleteCategory(req, id) {
  const c = await getCategory(id);
  if (await MenuItem.exists({ categoryId: c._id })) {
    throw conflict('This category still has items; move or delete them first, or deactivate the category', 'IN_USE');
  }
  await c.deleteOne();
  await record(req, 'menu.category.delete', c, snap(c), undefined);
  emitMenuUpdated(req.user.restaurantId);
}

/** Set sortOrder to each id's position. Every id must be one of this restaurant's categories. */
export async function reorderCategories(req, ids) {
  const found = await Category.countDocuments({ _id: { $in: ids } });
  if (found !== ids.length) throw notFound();
  await mongoose.connection.transaction(async (session) => {
    for (const [i, id] of ids.entries()) await Category.updateOne({ _id: id }, { sortOrder: i }, { session });
  });
  await AuditLog.create({
    restaurantId: req.user.restaurantId,
    actorId: req.user.id,
    action: 'menu.category.update',
    entity: 'category',
    after: { order: ids },
    ip: req.ip,
  });
  emitMenuUpdated(req.user.restaurantId);
  return listCategories();
}
