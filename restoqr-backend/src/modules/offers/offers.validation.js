import { z } from 'zod';

export const MAX_OFFER_DAYS = 90; // a "limited-time" offer is a few weeks, never a year: the cap keeps the countdown honest
const MIN_AHEAD_MS = 60_000;
const emptyToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

// Prices arrive as integer paisa (the client multiplies taka by 100); the offer must be cheaper than the regular price, and the end is
// one fixed instant between a minute and 90 days from now.
export const offerSchema = z
  .object({
    regularPaisa: z.number().int().min(100).max(10_000_000),
    offerPaisa: z.number().int().min(100).max(10_000_000),
    endsAt: z
      .string()
      .datetime({ offset: true })
      .transform((v) => new Date(v)),
    labelBn: z.preprocess(emptyToUndefined, z.string().trim().max(60).optional()),
    labelEn: z.preprocess(emptyToUndefined, z.string().trim().max(60).optional()),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.offerPaisa >= v.regularPaisa) ctx.addIssue({ code: 'custom', path: ['offerPaisa'], message: 'the offer price must be lower than the regular price' });
    if (!(v.endsAt instanceof Date)) return; // zod still runs this check after a field failed: a bad `endsAt` was already reported as an issue
    const ahead = v.endsAt.getTime() - Date.now();
    if (ahead < MIN_AHEAD_MS) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'the end must be at least a minute from now' });
    if (ahead > MAX_OFFER_DAYS * 86_400_000) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: `the end can be at most ${MAX_OFFER_DAYS} days from now` });
  });
