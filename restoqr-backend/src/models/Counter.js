import mongoose from '../config/mongoose.js';
import { isDhakaDay } from '../utils/time.js';

// One document per (restaurant, key); `seq` is only ever changed by an atomic $inc.
const counterSchema = new mongoose.Schema({
  restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
  key: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

counterSchema.index({ restaurantId: 1, key: 1 }, { unique: true });

export const Counter = mongoose.model('Counter', counterSchema);

const isDuplicateKey = (e) => e?.code === 11000;

/**
 * Next number of a named sequence for the CURRENT tenant, atomically. Concurrent callers each get a
 * distinct value; numbers are consecutive as long as the surrounding transaction commits.
 */
export async function nextSeq(key, { session } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const doc = await Counter.findOneAndUpdate({ key }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after', session });
      return doc.seq;
    } catch (e) {
      // Two first-ever callers can race on the upsert; the loser retries and just increments.
      if (!isDuplicateKey(e) || attempt >= 5) throw e;
    }
  }
}

/** Order numbers restart at 1 every Dhaka calendar day, per restaurant. */
export async function nextOrderNo(day, opts) {
  if (!isDhakaDay(day)) throw new RangeError('day must be a YYYY-MM-DD string');
  return nextSeq(`order:${day}`, opts);
}
