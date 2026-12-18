import { Call } from '../../models/Call.js';
import { Table } from '../../models/Table.js';
import { emitToRoom } from '../../sockets/index.js';
import { getTenantId } from '../../utils/tenantContext.js';
import { AppError, notFound } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';

export const COOLDOWN_MS = 60_000;

const safeEmit = (...args) => {
  try {
    emitToRoom(...args);
  } catch (err) {
    logger.warn({ err: err.message }, 'socket emit failed');
  }
};

/**
 * A customer calls the waiter or asks for the bill. One call per (table, type) per minute: the
 * check lives in the database, so it holds across restarts and several server instances.
 */
export async function placeCall(tableId, type) {
  const table = await Table.findOne({ _id: tableId, isActive: true });
  if (!table) throw notFound();

  const recent = await Call.findOne({ tableId: table._id, type, createdAt: { $gte: new Date(Date.now() - COOLDOWN_MS) } }).sort({ createdAt: -1 });
  if (recent) {
    const retryAfterSeconds = Math.max(1, Math.ceil((recent.createdAt.getTime() + COOLDOWN_MS - Date.now()) / 1000));
    throw new AppError(429, 'RATE_LIMITED', 'Already called, please wait a moment', { retryAfterSeconds });
  }

  const call = await Call.create({ tableId: table._id, type });
  safeEmit(getTenantId(), 'waiters', 'call:new', { id: String(call._id), tableId: String(table._id), tableLabel: table.label, type, at: call.createdAt });
  return { call, table };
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
  if (won) safeEmit(req.user.restaurantId, 'waiters', 'call:handled', { id: String(won._id) });
  const call = won ?? (await Call.findById(id));
  if (!call) throw notFound();
  const table = await Table.findById(call.tableId).select('label');
  return { call, label: table?.label ?? null };
}
