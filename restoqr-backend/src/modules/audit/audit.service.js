import { AuditLog } from '../../models/AuditLog.js';
import { User } from '../../models/User.js';
import { dhakaDayBounds } from '../../utils/time.js';

/** Newest first. Tenant-scoped by the plugin, so another restaurant's (or the platform's) rows are never returned. */
export async function listAudit({ action, actorId, from, to, cursor, limit }) {
  const createdAt = {};
  if (from || to) {
    if (from) createdAt.$gte = dhakaDayBounds(from).start;
    if (to || from) createdAt.$lt = dhakaDayBounds(to ?? from).end;
  }
  const rows = await AuditLog.find({
    ...(action && { action }),
    ...(actorId && { actorId }),
    ...((from || to) && { createdAt }),
    ...(cursor && { _id: { $lt: cursor } }),
  })
    .sort({ _id: -1 })
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const actors = await User.find({ _id: { $in: [...new Set(page.map((r) => String(r.actorId)).filter((id) => id !== 'undefined'))] } }).select('name role');
  return { rows: page, actors: new Map(actors.map((u) => [String(u._id), u])), nextCursor: rows.length > limit ? String(page[page.length - 1]._id) : null };
}
