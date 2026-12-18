import mongoose from '../config/mongoose.js';
import { CALL_TYPES, CALL_STATUSES } from './enums.js';

// "Call the waiter" / "request the bill" from a customer's table. Short-lived by design.
const callSchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    tableId: { type: mongoose.Schema.Types.ObjectId, ref: 'Table', required: true },
    type: { type: String, enum: CALL_TYPES, required: true },
    status: { type: String, enum: CALL_STATUSES, default: 'open' },
    handledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    handledAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

callSchema.index({ restaurantId: 1, status: 1, createdAt: -1 });
callSchema.index({ restaurantId: 1, tableId: 1, type: 1, createdAt: -1 }); // cooldown check
callSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 }); // calls are not records worth keeping

export const Call = mongoose.model('Call', callSchema);
