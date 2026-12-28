import { AuditLog } from '../../models/AuditLog.js';
import { User } from '../../models/User.js';
import { Refund } from '../../models/Refund.js';
import { Payment } from '../../models/Payment.js';
import { Order } from '../../models/Order.js';
import { Table } from '../../models/Table.js';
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
  return {
    rows: page,
    actors: new Map(actors.map((u) => [String(u._id), u])),
    context: await contextFor(page),
    nextCursor: rows.length > limit ? String(page[page.length - 1]._id) : null,
  };
}

const ids = (list) => [...new Set(list.filter(Boolean).map(String))];

/**
 * What the owner needs to read an entry without opening anything else: for a refund, payment or order row, the order number, the table, how it was
 * paid, why it was refunded and who asked and who approved. Looked up when the page is read (not stored), so rows written before this existed get it too.
 * Everything is fetched in a handful of batched queries for the whole page, inside the tenant context. A row whose record is gone simply gets no context.
 * Returns a Map keyed by the audit row's id.
 */
async function contextFor(page) {
  const refundIds = ids(page.filter((r) => r.entity === 'refund').map((r) => r.entityId));
  const refunds = refundIds.length ? await Refund.find({ _id: { $in: refundIds } }) : [];
  const refundById = new Map(refunds.map((r) => [String(r._id), r]));

  const paymentIds = ids([...page.filter((r) => r.entity === 'payment').map((r) => r.entityId), ...refunds.map((r) => r.paymentId)]);
  const payments = paymentIds.length ? await Payment.find({ _id: { $in: paymentIds } }).select('method amount orderIds') : [];
  const paymentById = new Map(payments.map((p) => [String(p._id), p]));

  const orderIds = ids([...page.filter((r) => r.entity === 'order').map((r) => r.entityId), ...refunds.map((r) => r.orderId), ...payments.map((p) => p.orderIds?.[0])]);
  const orders = orderIds.length ? await Order.find({ _id: { $in: orderIds } }) : [];
  const orderById = new Map(orders.map((o) => [String(o._id), o]));

  const tables = await Table.find({ _id: { $in: ids(orders.map((o) => o.tableId)) } }).select('label');
  const tableById = new Map(tables.map((t) => [String(t._id), t]));
  const people = await User.find({ _id: { $in: ids(refunds.flatMap((r) => [r.requestedBy, r.decidedBy])) } }).select('name');
  const personById = new Map(people.map((u) => [String(u._id), u.name]));

  const out = new Map();
  for (const row of page) {
    const refund = row.entity === 'refund' ? refundById.get(String(row.entityId)) : null;
    const payment = row.entity === 'payment' ? paymentById.get(String(row.entityId)) : refund ? paymentById.get(String(refund.paymentId)) : null;
    const orderId = row.entity === 'order' ? row.entityId : refund?.orderId ?? payment?.orderIds?.[0];
    const order = orderId ? orderById.get(String(orderId)) : null;
    if (!refund && !payment && !order) continue;
    out.set(String(row._id), {
      orderNo: order?.orderNo ?? null,
      orderDate: order?.orderDate ?? null,
      tableLabel: order ? (tableById.get(String(order.tableId))?.label ?? null) : null,
      method: payment?.method ?? null,
      paymentAmount: payment?.amount ?? null,
      refund: refund
        ? {
            amount: refund.amount,
            reasonCode: refund.reasonCode,
            note: refund.note ?? null,
            status: refund.status,
            requestedBy: personById.get(String(refund.requestedBy)) ?? null,
            decidedBy: refund.decidedBy ? (personById.get(String(refund.decidedBy)) ?? null) : null,
          }
        : null,
    });
  }
  return out;
}
