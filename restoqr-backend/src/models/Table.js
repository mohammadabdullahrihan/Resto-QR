import crypto from 'node:crypto';
import mongoose from '../config/mongoose.js';
import { TABLE_KINDS } from './enums.js';

/** 16 random bytes, base64url: 22 chars, 128 bits — unguessable and URL-safe. */
export const newQrToken = () => crypto.randomBytes(16).toString('base64url');

const tableSchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    label: { type: String, required: true, trim: true, minlength: 1, maxlength: 20 },
    section: { type: String, trim: true, maxlength: 40 },
    // 'takeaway' (D98): the restaurant's takeaway link. Its QR is the link; every order gets its own bill session, nothing is shared between guests. At most one per restaurant.
    kind: { type: String, enum: TABLE_KINDS, default: 'dine' },
    capacity: { type: Number, default: 4, min: 1, max: 50, validate: Number.isInteger },
    // Globally unique: the public QR URL resolves the table (and its tenant) from this alone.
    qrToken: { type: String, required: true, default: newQrToken },
    // Customer session tokens issued before this instant are rejected (QR regenerated).
    qrRotatedAt: { type: Date, default: null },
    // ms timestamp of the last time a TableSession of this table was closed (paid or idle). Customer table tokens carry the
    // value they were issued under (`ge`); an older one may still read but can no longer order/cancel/call. 0 = never closed.
    // Server-only: never in a DTO.
    guestEpoch: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    // When the customer last called the waiter / asked for the bill from this table. Claimed atomically by placeCall(),
    // which is what makes the 60 s cooldown hold when ten taps arrive in the same millisecond. Server-only: never in a DTO.
    lastCallAt: { waiter: { type: Date, default: null }, bill: { type: Date, default: null } },
  },
  { timestamps: true },
);

tableSchema.index({ qrToken: 1 }, { unique: true });
tableSchema.index({ restaurantId: 1, label: 1 }, { unique: true });
tableSchema.index({ restaurantId: 1, isActive: 1 });
tableSchema.index({ restaurantId: 1 }, { unique: true, partialFilterExpression: { kind: 'takeaway' } });

export const Table = mongoose.model('Table', tableSchema);
