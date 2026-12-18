import mongoose from '../config/mongoose.js';
import { SESSION_STATUSES } from './enums.js';

// One "visit" of a party at a table: from the first order until the bill is paid.
const tableSessionSchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    tableId: { type: mongoose.Schema.Types.ObjectId, ref: 'Table', required: true },
    status: { type: String, enum: SESSION_STATUSES, default: 'open' },
    // true while status ≠ closed. A separate field because partial indexes cannot express "≠".
    isOpen: { type: Boolean, default: true },
    openedAt: { type: Date, default: Date.now },
    closedAt: { type: Date, default: null },
    orderIds: {
      type: [mongoose.Schema.Types.ObjectId],
      validate: { validator: (v) => v.length <= 200, message: 'at most 200 orders per session' },
    },
  },
  { timestamps: true },
);

tableSessionSchema.pre('validate', function () {
  this.isOpen = this.status !== 'closed';
  if (this.status === 'closed' && !this.closedAt) this.closedAt = new Date();
});

tableSessionSchema.index({ restaurantId: 1, tableId: 1, closedAt: 1 });
// At most ONE open session per table, enforced by the database, not by hope.
tableSessionSchema.index({ restaurantId: 1, tableId: 1 }, { unique: true, partialFilterExpression: { isOpen: true } });
tableSessionSchema.index({ restaurantId: 1, isOpen: 1, openedAt: 1 });

export const TableSession = mongoose.model('TableSession', tableSessionSchema);

const isDuplicateKey = (e) => e?.code === 11000;

/**
 * The open session of a table, creating it if there is none. Safe under concurrency: the partial
 * unique index makes a second creator fail, and that caller simply re-reads the winner's session.
 * Pass `{ session }` to run inside a transaction (note: a duplicate-key error aborts a transaction,
 * so prefer calling this BEFORE starting the order transaction).
 */
export async function openOrAttachSession(tableId, { session } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await TableSession.findOneAndUpdate(
        { tableId, isOpen: true },
        { $setOnInsert: { status: 'open', openedAt: new Date(), orderIds: [] } },
        { upsert: true, returnDocument: 'after', session },
      );
    } catch (e) {
      if (!isDuplicateKey(e) || attempt >= 5) throw e;
    }
  }
}
