import mongoose from '../config/mongoose.js';
import { REFUND_REASONS, REFUND_STATUSES } from './enums.js';
import { updatedPaths } from './Order.js';

const isInt = { validator: Number.isInteger, message: '{PATH} must be an integer' };
const oid = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref });

// A refund request and the single decision made about it. Append-only: the only change a row ever
// sees is `requested -> approved|denied`, written by ONE conditional update (see refunds.service.js).
const refundSchema = new mongoose.Schema(
  {
    restaurantId: { ...oid('Restaurant'), required: true },
    paymentId: { ...oid('Payment'), required: true },
    orderId: { ...oid('Order'), required: true },
    amount: { type: Number, required: true, min: 1, validate: isInt }, // int paisa
    reasonCode: { type: String, enum: REFUND_REASONS, required: true },
    note: { type: String, trim: true, maxlength: 300 },
    status: { type: String, enum: REFUND_STATUSES, default: 'requested' },
    requestedBy: { ...oid('User'), required: true }, // server-derived from the session user
    decidedBy: oid('User'), // the APPROVER (manager/owner), proven by their PIN
    decidedVia: oid('User'), // the session user whose device submitted the decision
    decidedAt: Date,
    decisionNote: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true },
);

refundSchema.pre('validate', function () {
  if (this.reasonCode === 'other' && !this.note) this.invalidate('note', 'required when the reason is "other"');
});

refundSchema.index({ restaurantId: 1, status: 1, createdAt: -1 });
refundSchema.index({ restaurantId: 1, paymentId: 1 });

// ---- append-only guards -----------------------------------------------------------------------
const DECISION_PATHS = ['status', 'decidedBy', 'decidedVia', 'decidedAt', 'decisionNote', 'updatedAt'];

/** An update is allowed only as the one decision: the filter pins `status:'requested'` and nothing but the decision fields is written. */
function guardUpdate() {
  if (this.getFilter().status !== 'requested') throw new Error('Refunds can only be decided while they are requested');
  const bad = updatedPaths(this.getUpdate()).filter((p) => !DECISION_PATHS.includes(p));
  if (bad.length) throw new Error(`Refund.${bad[0]} is immutable`);
}
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace']) refundSchema.pre(op, guardUpdate);
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete']) {
  refundSchema.pre(op, () => {
    throw new Error('Refunds cannot be deleted');
  });
}
refundSchema.pre('save', function () {
  if (!this.isNew) throw new Error('Refunds are append-only; decide them with a conditional update');
});

export const Refund = mongoose.model('Refund', refundSchema);
