import mongoose from '../config/mongoose.js';

// Wrong-PIN strikes for the refund-approval PIN, counted per (approver, requester) PAIR: the requester is the logged-in
// user at whose counter the PIN was typed (usually the cashier). Typing a manager's PIN wrong can therefore only lock
// THAT requester out of THAT approver, never the approver for everybody else (utils/approval.js).
const approvalAttemptSchema = new mongoose.Schema({
  restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
  approverId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  requesterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Attempts reserved in the current streak (reserved BEFORE the PIN is compared). Reset by a correct PIN and when a lock has expired.
  failedAttempts: { type: Number, default: 0 },
  // Set by the 3rd wrong PIN; the pair is refused (429 PIN_LOCKED) until then.
  lockedUntil: { type: Date, default: null },
  // Last time an attempt was reserved: the window of the per-approver brake (sum of failedAttempts over 15 min).
  lastAttemptAt: { type: Date, default: null },
  // Wrong PINs of this pair over a rolling 24 h window (NOT reset by a correct PIN, nor by a lock lapsing): the streak
  // lock alone allows 36 guesses an hour for ever, which is enough to walk through a 4-digit PIN in days.
  dayFailures: { type: Number, default: 0 },
  dayStart: { type: Date, default: null },
});

approvalAttemptSchema.index({ restaurantId: 1, approverId: 1, requesterId: 1 }, { unique: true });
approvalAttemptSchema.index({ restaurantId: 1, approverId: 1, lastAttemptAt: 1 });

export const ApprovalAttempt = mongoose.model('ApprovalAttempt', approvalAttemptSchema);
