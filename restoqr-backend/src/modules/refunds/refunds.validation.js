import { z } from 'zod';
import { objectId, pin, pageQuery } from '../../utils/zod.js';
import { MAX_PAISA } from '../../utils/money.js';
import { REFUND_REASONS, REFUND_STATUSES } from '../../models/enums.js';

const note = z.string().trim().max(300);

// The requester, the status and the money limits are never read from the body.
export const createRefundSchema = z
  .object({
    paymentId: objectId,
    orderId: objectId,
    amount: z.number().int().min(1).max(MAX_PAISA),
    reasonCode: z.enum(REFUND_REASONS),
    note: note.optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.reasonCode === 'other' && !v.note) ctx.addIssue({ code: 'custom', path: ['note'], message: 'required when the reason is "other"' });
  });

/** Approve/deny: the approver (picked from a list) proves themselves with their own PIN. */
export const decideRefundSchema = z.object({ approverId: objectId, pin, note: note.optional() }).strict();

export const listRefundsQuery = pageQuery.extend({ status: z.enum(REFUND_STATUSES).optional(), paymentId: objectId.optional() });
