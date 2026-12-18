import { z } from 'zod';
import { objectId } from '../../utils/zod.js';
import { LIMITS } from '../../utils/pricing.js';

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
