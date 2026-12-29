import mongoose from '../config/mongoose.js';
import { PAYMENT_METHODS } from './enums.js';
import { updatedPaths } from './Order.js';

const isInt = { validator: Number.isInteger, message: '{PATH} must be an integer' };
const oid = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref });

export const TRX_ID = /^[A-Z0-9]{8,12}$/;
export const MOBILE_METHODS = ['bkash', 'nagad'];

// One payment settles one or more served orders of ONE table session. Written once, inside the
// payment transaction (P2-15); the only field that ever changes afterwards is `refundedAmount`.
const paymentSchema = new mongoose.Schema(
  {
    restaurantId: { ...oid('Restaurant'), required: true },
    sessionId: { ...oid('TableSession'), required: true },
    orderIds: {
      type: [mongoose.Schema.Types.ObjectId],
      validate: [
        { validator: (v) => v.length >= 1 && v.length <= 200, message: 'a payment covers 1–200 orders' },
        { validator: (v) => new Set(v.map(String)).size === v.length, message: 'orderIds must be unique' },
      ],
    },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    amount: { type: Number, required: true, min: 1, validate: isInt }, // int paisa, server-derived
    tip: { type: Number, default: 0, min: 0, validate: isInt }, // int paisa the guest adds on top (D97): not sales, not taxed, never refunded through the app
    tendered: { type: Number, min: 0, validate: isInt }, // cash only
    change: { type: Number, min: 0, validate: isInt }, // cash only
    trxId: { type: String, trim: true, uppercase: true },
    idempotencyKey: { type: String, required: true, trim: true, minlength: 8, maxlength: 64 },
    refundedAmount: { type: Number, default: 0, min: 0, validate: isInt },
    receivedBy: { ...oid('User'), required: true }, // server-derived from the token
    paidAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

/** Method-specific rules, so a bug in a service can never persist an inconsistent payment. */
paymentSchema.pre('validate', function () {
  if (this.isNew) {
    if (this.method === 'cash') {
      if (this.tendered == null) this.invalidate('tendered', 'required for cash');
      else if (this.tendered < this.amount + this.tip) this.invalidate('tendered', 'must cover the amount and the tip');
      else if (this.change !== this.tendered - this.amount - this.tip) this.invalidate('change', 'must equal tendered − amount − tip');
    } else if (this.tendered != null || this.change != null) {
      this.invalidate('tendered', 'only cash has tendered/change');
    }
    if (MOBILE_METHODS.includes(this.method)) {
      if (!this.trxId || !TRX_ID.test(this.trxId)) this.invalidate('trxId', 'required: 8–12 letters/digits');
    } else if (this.trxId) {
      this.invalidate('trxId', 'only bKash/Nagad payments carry a TrxID');
    }
  }
  if (this.refundedAmount > this.amount) this.invalidate('refundedAmount', 'cannot exceed the amount paid');
  if (this.isNew && this.tip > this.amount) this.invalidate('tip', 'cannot be more than the bill');
});

// Unique only when present (a string field: a partial index, not sparse, ignores the absent ones).
paymentSchema.index({ restaurantId: 1, sessionId: 1 });
paymentSchema.index({ restaurantId: 1, trxId: 1 }, { unique: true, partialFilterExpression: { trxId: { $type: 'string' } } });
paymentSchema.index({ restaurantId: 1, idempotencyKey: 1 }, { unique: true });
paymentSchema.index({ restaurantId: 1, paidAt: -1 });

const MUTABLE = ['refundedAmount', 'updatedAt']; // updatedAt is the timestamps plugin's own bookkeeping
const frozenPaths = (paths) => paths.filter((p) => !MUTABLE.includes(p));

/** A payment is a financial record: it is never deleted, and only `refundedAmount` may change. */
function guardUpdate() {
  const bad = frozenPaths(updatedPaths(this.getUpdate()));
  if (bad.length) throw new Error(`Payment.${bad[0]} is immutable`);
}
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace']) paymentSchema.pre(op, guardUpdate);
for (const op of ['deleteOne', 'deleteMany', 'findOneAndDelete']) {
  paymentSchema.pre(op, () => {
    throw new Error('Payments cannot be deleted');
  });
}
paymentSchema.pre('save', function () {
  if (this.isNew) return;
  const bad = frozenPaths(this.modifiedPaths());
  if (bad.length) throw new Error(`Payment.${bad[0]} is immutable`);
});

export const Payment = mongoose.model('Payment', paymentSchema);
