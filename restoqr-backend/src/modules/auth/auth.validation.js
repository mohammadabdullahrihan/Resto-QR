import { z } from 'zod';
import { newPassword } from '../../utils/zod.js';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});

export const pinLoginSchema = z.object({
  restaurantSlug: z.string().trim().toLowerCase().min(1).max(60),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must be 4-6 digits'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword,
});

// Six digits from the authenticator app, or a recovery code (16 hex characters, dashes optional).
const twoFactorCode = z.string().trim().regex(/^(\d{6}|[0-9a-fA-F]{4}(-?[0-9a-fA-F]{4}){3})$/, 'Enter the 6-digit code or a recovery code');

export const twoFactorVerifySchema = z.object({ challengeToken: z.string().min(20).max(2000), code: twoFactorCode });
export const twoFactorActivateSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });
