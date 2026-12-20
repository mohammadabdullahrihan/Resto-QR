import { User } from '../../models/User.js';
import { APPROVER_ROLES } from '../../models/enums.js';
import mongoose from '../../config/mongoose.js';
import { Refund } from '../../models/Refund.js';
import { Payment } from '../../models/Payment.js';
import { AuditLog } from '../../models/AuditLog.js';
import { getTenantId } from '../../utils/tenantContext.js';
import { verifyApproverPin } from '../../utils/approval.js';
import { AppError, forbidden, notFound } from '../../utils/errors.js';

const overRefund = (remaining) => new AppError(409, 'OVER_REFUND', 'The refund is more than what is left of this payment', { remaining });
const stateInvalid = () => new AppError(409, 'REFUND_STATE_INVALID', 'This refund has already been decided');

/**
 * A cashier (or manager/owner) asks for money back on a paid order. Nothing moves until an approver
 * confirms with their PIN. The requester comes from the session; the cap is checked here against what
 * is left of the payment and checked again, atomically, when the refund is approved.
 */
export async function requestRefund(actor, { paymentId, orderId, amount, reasonCode, note }) {
  const payment = await Payment.findById(paymentId);
  if (!payment || !payment.orderIds.some((id) => String(id) === String(orderId))) throw notFound();

  const remaining = payment.amount - payment.refundedAmount;
  if (amount > remaining) throw overRefund(remaining);

  let refund;
  await mongoose.connection.transaction(async (txn) => {
    [refund] = await Refund.create([{ paymentId: payment._id, orderId, amount, reasonCode, note, requestedBy: actor.id }], { session: txn });
    await AuditLog.create(
      [{ restaurantId: getTenantId(), actorId: actor.id, ip: actor.ip, action: 'refund.request', entity: 'refund', entityId: refund._id, after: { paymentId: String(payment._id), orderId: String(orderId), amount, reasonCode } }],
      { session: txn },
    );
  });
  return refund;
}

/** Newest first; cursor = id of the last refund of the previous page. */
export function listRefunds({ status, paymentId, cursor, limit }) {
  return Refund.find({ ...(status && { status }), ...(paymentId && { paymentId }), ...(cursor && { _id: { $lt: cursor } }) })
    .sort({ _id: -1 })
    .limit(limit + 1);
}

/**
 * Approve or deny a requested refund. `actor` is the logged-in session user (usually the cashier whose
 * counter it is); `approverId` + `pin` identify who actually decides. The PIN is checked first and its
 * failures (counted toward the lock of this approver+requester pair) persist even when the rest of this call is refused.
 */
export async function decideRefund(actor, id, decision, { approverId, pin, note }) {
  const refund = await Refund.findById(id);
  if (!refund) throw notFound();
  if (refund.status !== 'requested') throw stateInvalid();
  // Checked before the PIN so a refused self-approval never counts as a wrong guess.
  if (String(refund.requestedBy) === String(approverId)) throw forbidden('You cannot decide your own refund request', 'SELF_APPROVAL');

  const approver = await verifyApproverPin(approverId, pin, actor.id);
  const decidedAt = new Date();
  const approved = decision === 'approved';

  await mongoose.connection.transaction(async (txn) => {
    // The conditional update decides races: of two simultaneous decisions exactly one matches.
    const decided = await Refund.updateOne(
      { _id: refund._id, status: 'requested' },
      { $set: { status: decision, decidedBy: approver._id, decidedVia: actor.id, decidedAt, ...(note && { decisionNote: note }) } },
      { session: txn },
    );
    if (decided.modifiedCount !== 1) throw stateInvalid();

    if (approved) {
      // Atomic cap: only moves if the payment still has room, however many refunds are being approved at once.
      const moved = await Payment.updateOne(
        { _id: refund.paymentId, $expr: { $lte: [{ $add: ['$refundedAmount', refund.amount] }, '$amount'] } },
        { $inc: { refundedAmount: refund.amount } },
        { session: txn },
      );
      if (moved.modifiedCount !== 1) {
        const payment = await Payment.findById(refund.paymentId).session(txn);
        throw overRefund(payment ? payment.amount - payment.refundedAmount : 0);
      }
    }

    await AuditLog.create(
      [
        {
          restaurantId: getTenantId(),
          actorId: approver._id,
          ip: actor.ip,
          action: approved ? 'refund.approve' : 'refund.deny',
          entity: 'refund',
          entityId: refund._id,
          // Both people are recorded: who decided, and whose device submitted it.
          after: { decidedBy: String(approver._id), decidedVia: String(actor.id), amount: refund.amount, paymentId: String(refund.paymentId) },
        },
      ],
      { session: txn },
    );
  });

  return Refund.findById(refund._id);
}

/** Active owners/managers who have an approval PIN set: the people a cashier can ask. Tenant-scoped. */
export const listApprovers = () =>
  User.find({ isActive: true, role: { $in: APPROVER_ROLES }, pinHash: { $exists: true, $ne: null } })
    .sort({ name: 1 })
    .select('name role');
