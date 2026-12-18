import { z } from 'zod';
import { percentToBasisPoints } from './pricing.js';

/** 24-hex ObjectId string. */
export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'invalid id');
export const idParams = z.object({ id: objectId });

/** A percentage 0–100 with at most 2 decimals (what pricing.js accepts). */
export const percent = z.number().refine((v) => {
  try {
    percentToBasisPoints(v);
    return true;
  } catch {
    return false;
  }
}, 'must be between 0 and 100 with at most 2 decimals');

export const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(60)
  .regex(/^[a-z0-9-]+$/, 'only a-z, 0-9 and hyphen');

/** bcrypt only reads the first 72 BYTES; reject longer passwords instead of silently truncating. */
export const newPassword = z
  .string()
  .min(10, 'at least 10 characters')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'too long (max 72 bytes)');

export const pin = z.string().regex(/^\d{4,6}$/, 'PIN must be 4-6 digits');

/** Cursor pagination query: ?limit=1..100 (default 50) &cursor=<last id>. */
export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: objectId.optional(),
});
