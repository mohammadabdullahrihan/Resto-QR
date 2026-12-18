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
