import mongoose from '../config/mongoose.js';
import { ROLES } from './enums.js';

// One staff device that agreed to get alerts (D96). `endpoint` and `keys` are secrets of that device: they are used to send
// and never returned by any API. A device belongs to one person in one restaurant at a time (signing in elsewhere moves it).
const pushSubscriptionSchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ROLES, required: true }, // a copy, so an alert goes to the right roles without a join
    endpoint: { type: String, required: true, maxlength: 600 },
    keys: { p256dh: { type: String, required: true, maxlength: 200 }, auth: { type: String, required: true, maxlength: 100 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

pushSubscriptionSchema.index({ endpoint: 1 }, { unique: true }); // platform-wide: the same device is never two rows
pushSubscriptionSchema.index({ restaurantId: 1, role: 1 });
pushSubscriptionSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 }); // a device that never came back is forgotten after ~6 months

export const PushSubscription = mongoose.model('PushSubscription', pushSubscriptionSchema);
