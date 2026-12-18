import mongoose from '../config/mongoose.js';
import { PLANS, SUBSCRIPTION_STATUSES } from './enums.js';

// No restaurantId path: this IS the tenant, so the tenant plugin skips it.
const restaurantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9-]+$/ },
    logo: { publicId: String, url: String },
    phone: String,
    address: String,
    vatPercent: { type: Number, default: 0, min: 0, max: 100 },
    serviceChargePercent: { type: Number, default: 0, min: 0, max: 100 },
    settings: {
      requireWaiterConfirm: { type: Boolean, default: true },
      ordersEnabled: { type: Boolean, default: true },
    },
    plan: { type: String, enum: PLANS, default: 'free' },
    subscriptionStatus: { type: String, enum: SUBSCRIPTION_STATUSES, default: 'active' },
  },
  { timestamps: true },
);

export const Restaurant = mongoose.model('Restaurant', restaurantSchema);
