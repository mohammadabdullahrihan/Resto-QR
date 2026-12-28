import mongoose from '../config/mongoose.js';
import { CREATED_VIA, PLANS, SUBSCRIPTION_STATUSES } from './enums.js';

// No restaurantId path: this IS the tenant, so the tenant plugin skips it.
const restaurantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // Used in QR URLs and as the PIN-login restaurant code. Never changes after creation.
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 60,
      match: /^[a-z0-9-]+$/,
      immutable: true,
    },
    logo: { publicId: String, url: String, width: Number, height: Number },
    phone: String,
    address: String,
    vatPercent: { type: Number, default: 0, min: 0, max: 100 },
    serviceChargePercent: { type: Number, default: 0, min: 0, max: 100 },
    settings: {
      requireWaiterConfirm: { type: Boolean, default: true },
      ordersEnabled: { type: Boolean, default: true },
    },
    // Fixed for the Bangladesh launch; reports bucket days in this zone (docs/04_TRD.md §4).
    timezone: { type: String, enum: ['Asia/Dhaka'], default: 'Asia/Dhaka', immutable: true },
    plan: { type: String, enum: PLANS, default: 'free' },
    subscriptionStatus: { type: String, enum: SUBSCRIPTION_STATUSES, default: 'active' },
    // The end of the month the restaurant has paid for (D67): set by the super admin confirming a subscription payment. null = never paid.
    // Informational only: nothing locks automatically when it passes.
    paidUntil: { type: Date, default: null },
    // 'self' = the owner opened it with Google sign-in (D54); 'admin' = the super admin created it.
    createdVia: { type: String, enum: CREATED_VIA, default: 'admin', immutable: true },
    // Outlet group (D71): outlets of one owner share a groupId (the first outlet's _id). null = a stand-alone restaurant. Set only by the
    // super admin ("add outlet"). NOT a tenant key: every tenant model stays scoped by restaurantId alone.
    groupId: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: true },
);

restaurantSchema.index({ groupId: 1 });

export const Restaurant = mongoose.model('Restaurant', restaurantSchema);
