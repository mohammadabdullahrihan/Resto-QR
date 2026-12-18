import { z } from 'zod';
import { percent } from '../../utils/zod.js';

const text = (max) => z.string().trim().max(max);

export const logoSchema = z
  .object({
    publicId: z.string().min(1).max(200),
    url: z.string().url().max(500).startsWith('https://res.cloudinary.com/'),
    width: z.number().int().positive().max(10000),
    height: z.number().int().positive().max(10000),
  })
  .strict();

export const updateRestaurantSchema = z
  .object({
    name: text(100).min(1),
    phone: text(30),
    address: text(200),
    vatPercent: percent,
    serviceChargePercent: percent,
    requireWaiterConfirm: z.boolean(),
    ordersEnabled: z.boolean(),
    logo: logoSchema.nullable(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');
