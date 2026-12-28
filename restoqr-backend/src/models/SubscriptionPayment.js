import mongoose from '../config/mongoose.js';
import { SUBSCRIPTION_PAYMENT_METHODS, SUBSCRIPTION_PAYMENT_STATUSES } from './enums.js';

const isInt = { validator: Number.isInteger, message: '{PATH} must be an integer' };
const oid = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref });

export const TRX_ID = /^[A-Z0-9]{8,12}$/; // same shape the cashier's bKash/Nagad payments use (models/Payment.js)
export const BD_MOBILE = /^01[3-9][0-9]{8}$/;

// A restaurant's monthly fee, paid by hand to the platform's bKash/Nagad number (D67, docs/05_Schema.md 2.14). The owner submits the TrxID and the number
// it was sent from; the super admin matches it in the bKash/Nagad app and confirms or rejects. The app cannot verify a TrxID itself and holds no money.
// Tenant collection (restaurantId is stamped and filtered by the tenant plugin); the super admin reads and decides it unscoped.
// One entry per location a confirmed payment extended (D76). A plain sub-schema without _id: it is only ever written by the confirm update, never by save.
const periodSchema = new mongoose.Schema({ restaurantId: oid('Restaurant'), periodStart: Date, periodEnd: Date }, { _id: false });

const subscriptionPaymentSchema = new mongoose.Schema(
  {
    restaurantId: { ...oid('Restaurant'), required: true },
    method: { type: String, enum: SUBSCRIPTION_PAYMENT_METHODS, required: true },
    trxId: { type: String, required: true, trim: true, uppercase: true, match: TRX_ID },
    senderNumber: { type: String, required: true, trim: true, match: BD_MOBILE }, // always stored as 01XXXXXXXXX
    expectedPaisa: { type: Number, required: true, min: 1, validate: isInt }, // the fee at submit time, server-derived
    status: { type: String, enum: SUBSCRIPTION_PAYMENT_STATUSES, default: 'pending', required: true },
    submittedBy: { ...oid('User'), required: true },
    // D76: the locations of the owner's group this ONE payment renews (expectedPaisa covers all of them). Absent (not an empty array: `default: undefined`)
    // means just `restaurantId`. `restaurantId` stays the restaurant the owner was signed into and may or may not be among them.
    coversRestaurantIds: { type: [oid('Restaurant')], default: undefined },
    reviewedBy: oid('User'),
    reviewedAt: Date,
    rejectReason: { type: String, trim: true, maxlength: 200 },
    periodStart: Date, // set on confirm: the 30 days this payment bought
    periodEnd: Date, // top-level period = the payer's own (or the first covered location's when the payer is not covered)
    periods: { type: [periodSchema], default: undefined }, // set on confirm (D76): the period each covered location got
  },
  { timestamps: true },
);

// A TrxID belongs to ONE payment on the whole platform, so this index has no restaurantId in front. The tenant plugin only filters queries and stamps
// writes; it never touches indexes, so a platform-wide unique key works. Partial on "is a string" so a document without one (the raw rows the tenant
// matrix test inserts) never collides with another on null.
subscriptionPaymentSchema.index({ trxId: 1 }, { unique: true, partialFilterExpression: { trxId: { $type: 'string' } } });
subscriptionPaymentSchema.index({ restaurantId: 1, createdAt: -1 });
subscriptionPaymentSchema.index({ status: 1, createdAt: 1 }); // the super admin's queue, oldest first
// At most one pending submission per restaurant, enforced by the database so two quick taps cannot create two.
subscriptionPaymentSchema.index({ restaurantId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });

export const SubscriptionPayment = mongoose.model('SubscriptionPayment', subscriptionPaymentSchema);
