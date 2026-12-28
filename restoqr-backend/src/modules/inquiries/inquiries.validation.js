import { z } from 'zod';
import { INQUIRY_STATUS } from '../../models/enums.js';
import { objectId } from '../../utils/zod.js';

// Control characters (except tab and newline) have no place in a message and can confuse other systems.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
export const clean = (v) => (typeof v === 'string' ? v.replace(CONTROL, '') : v);
const emptyToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

// Spaces, "+", "-", "(", ")" and "." are what people type in a phone number; the rest must be digits (8-15).
export const phone = z
  .string()
  .trim()
  .max(30)
  .transform((v) => v.replace(/[\s+\-().]/g, ''))
  .refine((v) => /^\d{8,15}$/.test(v), 'enter a phone number with 8 to 15 digits');

export const contactSchema = z
  .object({
    name: z.preprocess(clean, z.string().trim().min(2).max(80)),
    phone,
    email: z.preprocess(emptyToUndefined, z.string().trim().toLowerCase().max(120).email().optional()),
    restaurantName: z.preprocess((v) => emptyToUndefined(clean(v)), z.string().trim().max(80).optional()),
    message: z.preprocess(clean, z.string().trim().min(10).max(1000)),
    lang: z.enum(['bn', 'en']).default('bn'),
    website: z.string().max(200).optional(), // honeypot: real visitors never see or fill it
  })
  .strict();

export const inquiriesQuery = z.object({
  status: z.enum(INQUIRY_STATUS).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: objectId.optional(),
});

export const inquiryStatusSchema = z.object({ status: z.enum(INQUIRY_STATUS) }).strict();
