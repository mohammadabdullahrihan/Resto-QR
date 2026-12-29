import mongoose from '../config/mongoose.js';
import { ORDER_STATUSES, ORDER_SOURCES, ORDER_ITEM_STATUSES, REJECTION_REASONS, CANCEL_REASONS } from './enums.js';
import { dhakaDate } from '../utils/time.js';

const isInt = { validator: Number.isInteger, message: '{PATH} must be an integer' };
const oid = (ref) => ({ type: mongoose.Schema.Types.ObjectId, ref });

// Snapshot of one ordered line. Names and prices are copied at order time and NEVER recomputed
// from the live menu, so later menu edits cannot change what a customer was charged.
const itemSchema = new mongoose.Schema({
  menuItemId: { ...oid('MenuItem'), required: true },
  nameSnapshot: { type: String, required: true, trim: true, maxlength: 80 },
  variantSnapshot: {
    type: new mongoose.Schema({ variantId: { type: mongoose.Schema.Types.ObjectId }, name: { type: String, required: true, maxlength: 40 }, priceDelta: { type: Number, required: true, validate: isInt } }, { _id: false }),
    default: null,
  },
  unitPrice: { type: Number, required: true, min: 1, validate: isInt }, // price + variant delta, int paisa
  qty: { type: Number, required: true, min: 1, max: 20, validate: isInt },
  note: { type: String, trim: true, maxlength: 120 },
  lineTotal: { type: Number, required: true, min: 1, validate: isInt }, // unitPrice × qty
  status: { type: String, enum: ORDER_ITEM_STATUSES, default: 'pending' }, // per-item KDS state
});

const money = { type: Number, required: true, min: 0, validate: isInt };

const orderSchema = new mongoose.Schema(
  {
    restaurantId: { ...oid('Restaurant'), required: true },
    tableId: { ...oid('Table'), required: true },
    sessionId: { ...oid('TableSession'), required: true },
    orderNo: { type: Number, required: true, min: 1, validate: isInt },
    orderDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // Dhaka calendar day of placedAt
    source: { type: String, enum: ORDER_SOURCES, required: true },
    status: { type: String, enum: ORDER_STATUSES, default: 'placed' },
    items: {
      type: [itemSchema],
      validate: { validator: (v) => v.length >= 1 && v.length <= 30, message: 'an order has 1 to 30 lines' },
    },
    subtotal: money,
    vat: money,
    serviceCharge: money,
    discount: { type: Number, default: 0, min: 0, max: 0, validate: isInt }, // always 0 in the MVP (NG-11)
    total: money,
    vatPercentSnapshot: { type: Number, required: true, min: 0, max: 100 },
    serviceChargePercentSnapshot: { type: Number, required: true, min: 0, max: 100 },
    clientOrderId: {
      type: String,
      trim: true,
      maxlength: 64,
      // Idempotency key: required for everything staff or customers submit.
      required: function required() {
        return this.source === 'qr' || this.source === 'waiter';
      },
    },
    tableNote: { type: String, trim: true, maxlength: 200 },
    // Takeaway only (D98): the random id inside the guest's token. Lets a guest read and cancel only their own orders. Server-only, never in a DTO.
    guestParty: { type: String, maxlength: 40 },
    etaMin: { type: Number, min: 1, max: 180, validate: { validator: (v) => v == null || Number.isInteger(v), message: 'etaMin must be an integer' }, default: null }, // "ready in about N minutes": the longest prep time among the dishes, set at ordering (guest tracking shows it)
    placedAt: { type: Date, default: Date.now },
    confirmedAt: Date,
    confirmedBy: oid('User'),
    rejectedAt: Date,
    rejectedBy: oid('User'),
    rejectionReasonCode: { type: String, enum: REJECTION_REASONS },
    rejectionNote: { type: String, trim: true, maxlength: 200 },
    cancelledAt: Date,
    cancelledBy: oid('User'), // null/absent when the customer cancelled
    cancelReasonCode: { type: String, enum: CANCEL_REASONS },
    preparingAt: Date,
    readyAt: Date,
    servedAt: Date,
    paidAt: Date,
    paymentId: oid('Payment'),
  },
  { timestamps: true },
);

orderSchema.index({ restaurantId: 1, status: 1, placedAt: 1 }); // waiter inbox, KDS
orderSchema.index({ restaurantId: 1, clientOrderId: 1 }, { unique: true, partialFilterExpression: { clientOrderId: { $type: 'string' } } }); // idempotency
orderSchema.index({ restaurantId: 1, orderDate: 1, orderNo: 1 }, { unique: true });
orderSchema.index({ restaurantId: 1, tableId: 1, status: 1 }); // table views
orderSchema.index({ restaurantId: 1, sessionId: 1 }); // billing
orderSchema.index({ restaurantId: 1, placedAt: -1 }); // reports, ?since=

// ---- invariants -----------------------------------------------------------------------------

// Fields that become read-only once an order leaves `placed`.
const FROZEN = ['items', 'subtotal', 'vat', 'serviceCharge', 'discount', 'total', 'vatPercentSnapshot', 'serviceChargePercentSnapshot', 'tableId', 'sessionId', 'orderNo', 'orderDate', 'clientOrderId', 'source', 'placedAt', 'guestParty'];

// What identifies a line apart from its KDS status: this must never change after `placed`.
const lineIdentity = (items) => JSON.stringify(items.map((i) => [String(i._id), String(i.menuItemId), i.nameSnapshot, i.variantSnapshot?.name ?? null, i.variantSnapshot?.priceDelta ?? null, i.unitPrice, i.qty, i.note ?? null, i.lineTotal]));

orderSchema.post('init', function remember() {
  this.$locals.statusWhenLoaded = this.status;
  this.$locals.linesWhenLoaded = lineIdentity(this.items);
});

function freeze() {
  if (this.isNew) return;
  if (this.$locals.statusWhenLoaded === 'placed') return; // edits (and the confirm that applies them) happen while still `placed`
  if (lineIdentity(this.items) !== this.$locals.linesWhenLoaded) throw new Error('Order items are immutable after confirmation');
  const bad = FROZEN.find((path) => path !== 'items' && this.isModified(path));
  if (bad) throw new Error(`Order.${bad} is immutable after confirmation`);
}
// Runs before the totals check so an illegal edit is reported as such, not as a "wrong total".
orderSchema.pre('validate', freeze);
orderSchema.pre('save', freeze);

/** Money must add up exactly; a bug in a service can never persist an inconsistent order. */
orderSchema.pre('validate', function checkTotals() {
  if (!this.orderDate && this.placedAt) this.orderDate = dhakaDate(this.placedAt);
  if (this.placedAt && this.orderDate !== dhakaDate(this.placedAt)) {
    this.invalidate('orderDate', 'must be the Dhaka calendar day of placedAt');
  }
  let subtotal = 0;
  for (const [i, it] of this.items.entries()) {
    if (it.lineTotal !== it.unitPrice * it.qty) this.invalidate(`items.${i}.lineTotal`, 'must equal unitPrice × qty');
    subtotal += it.lineTotal;
  }
  if (this.items.length && this.subtotal !== subtotal) this.invalidate('subtotal', 'must equal the sum of line totals');
  if (this.total !== this.subtotal + this.vat + this.serviceCharge - this.discount) {
    this.invalidate('total', 'must equal subtotal + vat + serviceCharge − discount');
  }
});

const UPDATE_OPS = ['$set', '$unset', '$inc', '$mul', '$min', '$max', '$push', '$pull', '$pop', '$addToSet', '$rename', '$setOnInsert'];

/** Every field path an update document would touch, whether written as operators or as a replacement. */
export function updatedPaths(update) {
  if (!update) return [];
  const docs = Array.isArray(update) ? update : [update];
  const paths = [];
  for (const d of docs) {
    for (const [k, v] of Object.entries(d)) {
      if (UPDATE_OPS.includes(k)) paths.push(...Object.keys(v ?? {}));
      else paths.push(k);
    }
  }
  return paths;
}

// An item's own `status` may change at any time (`items.0.status`, `items.$.status`, `items.$[].status`).
const isItemStatusPath = (p) => /^items\.(\d+|\$|\$\[[^\]]*\])\.status$/.test(p);
const isFrozen = (p) => FROZEN.some((f) => p === f || p.startsWith(`${f}.`)) && !isItemStatusPath(p);

/**
 * Query-level guard: a bulk/conditional update may only touch the frozen fields when the filter
 * itself pins `status: 'placed'` (that is how the edit-before-confirm write is expressed).
 */
function guardUpdate() {
  const status = this.getFilter().status;
  if (status === 'placed') return;
  const bad = updatedPaths(this.getUpdate()).filter(isFrozen);
  if (bad.length) throw new Error(`Order.${bad[0]} is immutable after confirmation`);
}
for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace']) orderSchema.pre(op, guardUpdate);

export const Order = mongoose.model('Order', orderSchema);
