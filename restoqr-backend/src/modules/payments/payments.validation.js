import { z } from 'zod';
import { objectId } from '../../utils/zod.js';
import { MAX_PAISA } from '../../utils/money.js';
import { PAYMENT_METHODS } from '../../models/enums.js';
import { TRX_ID, MOBILE_METHODS } from '../../models/Payment.js';

// The amount is NEVER accepted: the server adds up the orders' own totals. The client says which
// orders it is settling, how the customer pays, and a key that makes a retry harmless.
export const createPaymentSchema = z
  .object({
    sessionId: objectId,
    orderIds: z.array(objectId).min(1).max(200),
    method: z.enum(PAYMENT_METHODS),
    tip: z.number().int().min(0).max(MAX_PAISA).optional(), // what the guest adds on top, paisa (D97); the server refuses more than the bill
    tendered: z.number().int().min(0).max(MAX_PAISA).optional(), // cash handed over, paisa
    trxId: z.string().trim().toUpperCase().regex(TRX_ID, '8–12 letters or digits').optional(), // bKash / Nagad
    idempotencyKey: z.string().uuid(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const add = (path, message) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (new Set(v.orderIds).size !== v.orderIds.length) add('orderIds', 'must not repeat an order');
    if (v.method === 'cash' && v.tendered === undefined) add('tendered', 'required for cash');
    if (v.method !== 'cash' && v.tendered !== undefined) add('tendered', 'only for cash');
    if (MOBILE_METHODS.includes(v.method) && v.trxId === undefined) add('trxId', 'required for bKash and Nagad');
    if (!MOBILE_METHODS.includes(v.method) && v.trxId !== undefined) add('trxId', 'only for bKash and Nagad');
  });
