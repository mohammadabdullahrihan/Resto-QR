import { z } from 'zod';

const idToken = z.string().min(100).max(4000);
// Empty or missing when Turnstile is not configured (development); the service decides whether it is needed.
const captchaToken = z.string().max(4096).optional();

export const googleLoginSchema = z.object({ idToken, captchaToken });

export const googleRegisterSchema = z.object({
  idToken,
  captchaToken,
  restaurantName: z.string().trim().min(2).max(80),
  // Optional: a short code for QR links. Left out, it is made from the name. Never changes after creation.
  restaurantSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/, 'Use 3 to 40 letters, digits or dashes')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});
