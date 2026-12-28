import { z } from 'zod';
import { percent, slug } from '../../utils/zod.js';
import { PLANS } from '../../models/enums.js';

export const createRestaurantSchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug,
  vatPercent: percent.default(0),
  serviceChargePercent: percent.default(0),
  plan: z.enum(PLANS).default('free'),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(200).optional(),
  owner: z.object({
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().toLowerCase().email().max(254),
  }),
});

// D71: an extra outlet of an existing restaurant. VAT, service charge and plan start as the source's, so they are not asked for here.
export const createOutletSchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug,
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(200).optional(),
});

// D86: the idle-restaurants list. `days` is how long without any activity counts as idle (default 60).
export const idleQuery = z.object({ days: z.coerce.number().int().min(14).max(365).default(60) });

// Deleting a restaurant (D82): the superadmin types the restaurant's code to confirm.
export const deleteRestaurantSchema = z.object({ confirmSlug: z.string().trim().min(1).max(60) });
