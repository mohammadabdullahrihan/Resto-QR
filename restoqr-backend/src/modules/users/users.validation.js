import { z } from 'zod';
import { pin } from '../../utils/zod.js';
import { ROLES } from '../../models/enums.js';

const tenantRoles = ROLES.filter((r) => r !== 'superadmin');
// Roles an existing account may be moved to. `owner` and `superadmin` are never reachable by an edit.
const staffRoles = ['waiter', 'kitchen', 'cashier', 'manager'];
const name = z.string().trim().min(1).max(100);
const email = z.string().trim().toLowerCase().email().max(254);

export const createUserSchema = z.object({
  name,
  role: z.enum(tenantRoles),
  email: email.optional(),
  pin: pin.optional(),
});

export const updateUserSchema = z
  .object({ name: name.optional(), email: email.optional(), role: z.enum(staffRoles).optional() })
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');

export const resetPinSchema = z.object({ pin });

export const listUsersQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z
    .string()
    .regex(/^[a-f0-9]{24}$/i)
    .optional(),
  role: z.enum(tenantRoles).optional(),
  active: z.enum(['true', 'false']).optional(),
});

