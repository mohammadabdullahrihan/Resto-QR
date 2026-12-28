import mongoose from '../config/mongoose.js';
import { ROLES } from './enums.js';

// Superadmin two-factor. The seed is sealed (AES-256-GCM) and never selected by default; recovery codes
// are stored as SHA-256 of 64 random bits, which is enough because they are not guessable like passwords.
const recoveryCodeSchema = new mongoose.Schema({ hash: { type: String, required: true }, usedAt: { type: Date, default: null } }, { _id: false });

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
    // Set for onboarding/temporary passwords; the user must change it before doing anything else.
    mustChangePassword: { type: Boolean, default: false },
    lastLoginAt: Date,
    totpSecret: { type: String, select: false },
    totpEnabled: { type: Boolean, default: false },
    totpLastStep: { type: Number, default: -1, select: false },
    recoveryCodes: { type: [recoveryCodeSchema], select: false, default: undefined },
    // Google sign-in through Firebase (D54): the Firebase user id of the linked Google account, and its profile photo. Never superadmin.
    googleSub: { type: String, trim: true, maxlength: 128, select: false },
    avatarUrl: { type: String, trim: true, maxlength: 500, match: /^https:\/\/[a-z0-9.-]*googleusercontent\.com\//i },
    // Outlet group (D71): only a group OWNER has it. The owner may switch to any active restaurant with the same groupId. Never returned as such (the API says isGroupOwner).
    groupId: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: true },
);

// Email is globally unique (login is by email alone); sparse so PIN-only staff need none.
userSchema.index({ email: 1 }, { unique: true, sparse: true });
userSchema.index({ googleSub: 1 }, { unique: true, sparse: true });
userSchema.index({ restaurantId: 1, role: 1 });
// Only group owners carry a groupId (everyone else stores null), so the index holds just those few rows.
userSchema.index({ groupId: 1 }, { partialFilterExpression: { groupId: { $type: 'objectId' } } });

export const User = mongoose.model('User', userSchema);
