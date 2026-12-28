import { z } from 'zod';
import { SUBSCRIPTION_PAYMENT_METHODS, SUBSCRIPTION_PAYMENT_STATUSES } from '../../models/enums.js';
import { TRX_ID, BD_MOBILE } from '../../models/SubscriptionPayment.js';
import { objectId } from '../../utils/zod.js';

// A bKash/Nagad number as people type it: "+8801712345678", "8801712-345678", "01712 345678". Stored as 01XXXXXXXXX.
const senderNumber = z
  .string()
  .trim()
  .max(30)
  .transform((v) => v.replace(/[\s-]/g, '').replace(/^(\+?880)(?=1)/, '0'))
  .refine((v) => BD_MOBILE.test(v), 'enter a Bangladesh mobile number (01XXXXXXXXX or +8801XXXXXXXXX)');

// Not strict on purpose: an `amount` (or anything else) sent by the client is dropped, never read. The fee is the server's.
// `restaurantIds` (D76, optional): the locations of the owner's own group this one payment renews. Lower-cased so one id cannot be named twice in two cases.
// Whether they belong to the group is the service's decision; the amount is derived there too.
export const submitPaymentSchema = z.object({
  method: z.enum(SUBSCRIPTION_PAYMENT_METHODS),
  trxId: z.string().trim().toUpperCase().regex(TRX_ID, '8–12 letters or digits'),
  senderNumber,
  restaurantIds: z
    .array(objectId.transform((v) => v.toLowerCase()))
    .min(1)
    .max(50)
    .refine((ids) => new Set(ids).size === ids.length, 'each location only once')
    .optional(),
});

export const listPaymentsQuery = z.object({
  status: z.enum([...SUBSCRIPTION_PAYMENT_STATUSES, 'all']).default('pending'),
  restaurantId: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: objectId.optional(),
});

export const rejectPaymentSchema = z.object({ reason: z.string().trim().min(1).max(200) }).strict();
