import { z } from 'zod';
import { dhakaDate, isDhakaDay, dhakaDaysInRange } from '../../utils/time.js';
import { objectId, pageQuery } from '../../utils/zod.js';
import { AUDIT_ACTIONS } from '../../models/enums.js';

const day = z.string().refine(isDhakaDay, 'must be a real day, YYYY-MM-DD');

/** `?action=&actorId=&from=&to=&cursor=&limit=` — days are Asia/Dhaka, inclusive; a range is at most 366 days. */
export const listAuditQuery = pageQuery
  .extend({ action: z.enum(AUDIT_ACTIONS).optional(), actorId: objectId.optional(), from: day.optional(), to: day.optional() })
  .superRefine((q, ctx) => {
    const from = q.from ?? q.to;
    const to = q.to ?? q.from ?? dhakaDate();
    if (!from || !isDhakaDay(from) || !isDhakaDay(to)) return; // a malformed day is already reported on its own field
    if (to < from) ctx.addIssue({ code: 'custom', path: ['to'], message: 'must not be before "from"' });
    else if (dhakaDaysInRange(from, to) > 366) ctx.addIssue({ code: 'custom', path: ['to'], message: 'range is at most 366 days' });
  });
