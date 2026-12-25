import { Inquiry } from '../models/Inquiry.js';
import { runUnscoped } from '../utils/tenantContext.js';

export const KEEP_MS = 365 * 24 * 60 * 60 * 1000; // owner decision (D43): handled contact messages are kept 12 months

/**
 * Delete contact-form messages that were marked handled more than 12 months ago (the Contact page says so). New and read
 * messages are never deleted: someone still has to answer them. Only `handledAt` counts, so moving a message back to
 * "new" (which clears it) saves it.
 */
export function purgeHandledInquiries({ now = new Date(), keepMs = KEEP_MS } = {}) {
  return runUnscoped(async () => {
    const res = await Inquiry.deleteMany({ status: 'handled', handledAt: { $lt: new Date(now.getTime() - keepMs) } });
    return { deleted: res.deletedCount ?? 0 };
  });
}
