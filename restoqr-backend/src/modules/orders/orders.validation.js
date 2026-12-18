import { z } from 'zod';
import { objectId } from '../../utils/zod.js';
import { LIMITS } from '../../utils/pricing.js';
import { ORDER_STATUSES, REJECTION_REASONS, CANCEL_REASONS } from '../../models/enums.js';

export const orderLineSchema = z
  .object({
    menuItemId: objectId,
    variantId: objectId.optional(),
    qty: z.number().int().min(1).max(LIMITS.maxQty),
    note: z.string().trim().max(120).optional(),
  })
  .strict();

// Prices, totals, status and restaurant/table-of-a-customer are NEVER accepted from the client.
export const orderItemsSchema = z.array(orderLineSchema).min(1).max(LIMITS.maxLines);

export const clientOrderId = z.string().uuid();

/** Customer (QR) order: the table comes from the table token, not from the body. */
export const publicOrderSchema = z
  .object({ clientOrderId, items: orderItemsSchema, tableNote: z.string().trim().max(200).optional() })
  .strict();

/** Waiter-entered order on behalf of a table. */
export const staffOrderSchema = z
  .object({ clientOrderId, tableId: objectId, items: orderItemsSchema, tableNote: z.string().trim().max(200).optional() })
  .strict();

/** Confirm a placed order, optionally replacing its lines first (the waiter fixed what the customer sent). */
export const confirmOrderSchema = z.object({ items: orderItemsSchema.optional() }).strict();

export const rejectOrderSchema = z.object({ reasonCode: z.enum(REJECTION_REASONS), note: z.string().trim().max(200).optional() }).strict();

// Only the kitchen/floor progress steps can be requested. `paid` is set by the payment flow, never here.
export const advanceStatusSchema = z.object({ status: z.enum(['preparing', 'ready', 'served']) }).strict();

export const cancelOrderSchema = z.object({ reasonCode: z.enum(CANCEL_REASONS).optional(), note: z.string().trim().max(200).optional() }).strict();

export const listOrdersQuery = z.object({
  // comma-separated, e.g. status=placed,confirmed
  status: z
    .string()
    .transform((v) => v.split(',').map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.enum(ORDER_STATUSES)).min(1).max(ORDER_STATUSES.length))
    .optional(),
  tableId: objectId.optional(),
  since: z.string().datetime().optional(),
  cursor: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
