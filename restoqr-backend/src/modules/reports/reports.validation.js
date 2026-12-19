import { z } from 'zod';
import { dhakaDate, isDhakaDay, dhakaDaysInRange } from '../../utils/time.js';

export const MAX_RANGE_DAYS = 366;

const day = z.string().refine(isDhakaDay, 'must be a real day, YYYY-MM-DD');

const rangeFields = { from: day.optional(), to: day.optional() };
const checkRange = (q, ctx) => {
  if (q.to < q.from) ctx.addIssue({ code: 'custom', path: ['to'], message: 'must not be before "from"' });
  else if (dhakaDaysInRange(q.from, q.to) > MAX_RANGE_DAYS) ctx.addIssue({ code: 'custom', path: ['to'], message: `range is at most ${MAX_RANGE_DAYS} days` });
};
const withDefaults = (q) => {
  const today = dhakaDate();
  return { ...q, from: q.from ?? q.to ?? today, to: q.to ?? q.from ?? today };
};

/** `?from=&to=` are Asia/Dhaka calendar days, inclusive; both default to today. */
export const rangeQuery = z.object(rangeFields).transform(withDefaults).superRefine(checkRange);

export const topItemsQuery = z
  .object({ ...rangeFields, limit: z.coerce.number().int().min(1).max(50).default(10) })
  .transform(withDefaults)
  .superRefine(checkRange);
