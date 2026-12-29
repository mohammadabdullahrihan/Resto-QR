import { z } from 'zod';
import { TABLE_KINDS } from '../../models/enums.js';

const label = z.string().trim().min(1).max(20);
const section = z.string().trim().max(40);
const capacity = z.number().int().min(1).max(50);

export const createTableSchema = z.object({ label, section: section.optional(), capacity: capacity.optional(), kind: z.enum(TABLE_KINDS).optional() }).strict();

export const updateTableSchema = z
  .object({ label, section, capacity, isActive: z.boolean() })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');

export const listTablesQuery = z.object({ active: z.enum(['true', 'false']).optional() });
