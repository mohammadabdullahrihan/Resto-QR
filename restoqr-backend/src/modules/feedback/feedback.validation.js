import { z } from 'zod';

export const COMMENT_MAX = 300;

// What the guest sends: the stars and, if they want, a few words. The order and table come from the URL and the token.
export const giveFeedbackSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z
      .string()
      .trim()
      .max(COMMENT_MAX)
      .optional()
      .transform((v) => (v ? v : undefined)),
  })
  .strict();

export const listFeedbackQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
});
