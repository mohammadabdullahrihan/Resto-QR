import { Call } from '../../models/Call.js';
import { Table } from '../../models/Table.js';
import { emitSafe } from '../../sockets/emit.js';
import { notifyStaff } from '../push/push.service.js';
import { EVENTS, ROOMS } from '../../sockets/events.js';
import { getTenantId } from '../../utils/tenantContext.js';
import { AppError, notFound } from '../../utils/errors.js';

export const COOLDOWN_MS = 60_000;


/**
 * A customer calls the waiter or asks for the bill. One call per (table, type) per minute.
 * The cooldown is CLAIMED with one conditional update on the table (the new `lastCallAt` time goes in only if the
 * old one is missing or older than the cooldown), so ten taps in the same millisecond make exactly one call: a
 * "look, then insert" check lets every one of them through. The claim lives in the database, so it holds across
 * restarts and several server instances.
 */
export async function placeCall(tableId, type) {
  const field = `lastCallAt.${type}`;
  const now = new Date();
  const before = await Table.findOneAndUpdate(
    { _id: tableId, isActive: true, $or: [{ [field]: null }, { [field]: { $lt: new Date(now.getTime() - COOLDOWN_MS) } }] },
    { $set: { [field]: now } },
    { returnDocument: 'before' },
  );

  if (!before) {
    const table = await Table.findOne({ _id: tableId, isActive: true });
    if (!table) throw notFound();
    const last = table.lastCallAt?.[type]?.getTime() ?? 0;
    const retryAfterSeconds = Math.max(1, Math.ceil((last + COOLDOWN_MS - Date.now()) / 1000));
    throw new AppError(429, 'RATE_LIMITED', 'Already called, please wait a moment', { retryAfterSeconds });
  }

  let call;
  try {
    call = await Call.create({ tableId: before._id, type });
  } catch (err) {
    await Table.updateOne({ _id: before._id }, { $set: { [field]: before.lastCallAt?.[type] ?? null } }); // no call was made, so no cooldown was earned
    throw err;
  }
  emitSafe(getTenantId(), ROOMS.WAITERS, EVENTS.CALL_NEW, { id: String(call._id), tableId: String(before._id), tableLabel: before.label, type, at: call.createdAt });
  notifyStaff(getTenantId(), type === 'bill' ? ['cashier', 'waiter', 'manager', 'owner'] : ['waiter', 'manager', 'owner'], { title: type === 'bill' ? 'বিল চাইছে' : 'ওয়েটার ডাকছে', body: `টেবিল ${before.label}`, url: type === 'bill' ? '/staff/cashier' : '/staff/waiter', tag: `call-${call._id}` });
  return { call, table: before };
}

/** Staff list; open calls by default, oldest first so the longest-waiting table is on top. */
export async function listCalls({ status = 'open', limit }) {
  const calls = await Call.find({ status }).sort({ createdAt: status === 'open' ? 1 : -1 }).limit(limit);
  const tables = await Table.find({ _id: { $in: [...new Set(calls.map((c) => String(c.tableId)))] } }).select('label');
  const labels = new Map(tables.map((t) => [String(t._id), t.label]));
  return { calls, labels };
}

/** Mark a call handled. Idempotent: if two waiters tap at once the first one stays the handler. */
export async function handleCall(req, id) {
  const won = await Call.findOneAndUpdate({ _id: id, status: 'open' }, { $set: { status: 'handled', handledBy: req.user.id, handledAt: new Date() } }, { returnDocument: 'after' });
  if (won) emitSafe(req.user.restaurantId, ROOMS.WAITERS, EVENTS.CALL_HANDLED, { id: String(won._id) });
  const call = won ?? (await Call.findById(id));
  if (!call) throw notFound();
  const table = await Table.findById(call.tableId).select('label');
  return { call, label: table?.label ?? null };
}
