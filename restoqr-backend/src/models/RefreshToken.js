import mongoose from '../config/mongoose.js';

// One row per issued refresh token. Tokens are rotated on every use; presenting an already-used
// token revokes the whole family (theft signal). Documents expire via the TTL index.
const refreshTokenSchema = new mongoose.Schema({
  jti: { type: String, required: true, unique: true },
  familyId: { type: String, required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  usedAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

export const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);
