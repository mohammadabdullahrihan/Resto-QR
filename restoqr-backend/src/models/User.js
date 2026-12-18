import mongoose from '../config/mongoose.js';

export const ROLES = ['superadmin', 'owner', 'manager', 'cashier', 'waiter', 'kitchen'];
// Roles that may sign in with a PIN (restaurant slug + PIN) on a shared tablet.
export const PIN_ROLES = ['waiter', 'kitchen'];

const userSchema = new mongoose.Schema(
  {
    // null only for superadmin. The tenant plugin stamps/filters it for everyone else.
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', default: null },
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    passwordHash: { type: String, select: false },
    pinHash: { type: String, select: false },
    role: { type: String, enum: ROLES, required: true },
    isActive: { type: Boolean, default: true },
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    lastLoginAt: Date,
  },
  { timestamps: true },
);

// Email is globally unique (login is by email alone); sparse so PIN-only staff need none.
userSchema.index({ email: 1 }, { unique: true, sparse: true });
userSchema.index({ restaurantId: 1, role: 1 });

export const User = mongoose.model('User', userSchema);
