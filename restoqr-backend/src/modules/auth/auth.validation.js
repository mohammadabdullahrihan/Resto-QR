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
