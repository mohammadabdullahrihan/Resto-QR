import { TableSession } from '../../models/TableSession.js';
import { Table, newQrToken } from '../../models/Table.js';
import { AuditLog } from '../../models/AuditLog.js';
import { conflict, notFound } from '../../utils/errors.js';
import { dropTable } from '../../sockets/emit.js';

const dupLabel = () => conflict('A table with this label already exists', 'DUPLICATE');
const isDuplicateKey = (e) => e?.code === 11000;
const snap = (t) => ({ label: t.label, section: t.section ?? null, capacity: t.capacity, isActive: t.isActive });

const record = (req, action, t, before, after) =>
  AuditLog.create({ restaurantId: req.user.restaurantId, actorId: req.user.id, action, entity: 'table', entityId: t._id, before, after, ip: req.ip });

export const listTables = ({ active } = {}) => Table.find(active ? { isActive: active === 'true' } : {}).sort({ label: 1, _id: 1 }).collation({ locale: 'en', numericOrdering: true });

export async function getTable(id) {
  const t = await Table.findById(id);
  if (!t) throw notFound();
  return t;
}

export async function createTable(req, input) {
  let t;
  try {
    t = await Table.create({ ...input, qrToken: newQrToken() });
  } catch (e) {
    if (isDuplicateKey(e) && e.keyPattern?.label !== undefined) throw dupLabel();
    throw e;
  }
  await record(req, 'table.create', t, undefined, snap(t));
  return t;
}

export async function updateTable(req, id, input) {
  const t = await getTable(id);
  const before = snap(t);
  Object.assign(t, input);
  try {
    await t.save();
  } catch (e) {
    if (isDuplicateKey(e)) throw dupLabel();
    throw e;
  }
  if (!t.isActive) dropTable(req.user.restaurantId, t._id);
  await record(req, 'table.update', t, before, snap(t));
  return t;
}

/** Issue a new QR token. The old printed QR stops working at once, and every customer session
 *  started from it is rejected (tableAuth compares the token's `rot` claim to `qrRotatedAt`). */
export async function rotateQr(req, id) {
  const t = await getTable(id);
  t.qrToken = newQrToken();
  t.qrRotatedAt = new Date();
  await t.save();
  dropTable(req.user.restaurantId, t._id); // customers of the old QR are disconnected
  await record(req, 'table.qr_rotate', t);
  return t;
}

/** A table that has had sessions is kept (deactivated) so history stays intact. */
const hasSessions = (tableId) => TableSession.exists({ tableId });

export async function deleteTable(req, id) {
  const t = await getTable(id);
  const before = snap(t);
  const kept = !!(await hasSessions(t._id));
  if (kept) {
    t.isActive = false;
    await t.save();
  } else {
    await t.deleteOne();
  }
  dropTable(req.user.restaurantId, t._id);
  await record(req, 'table.update', t, before, { ...snap(t), deleted: !kept });
  return { kept };
}
