import { z } from 'zod';
import { objectId } from '../../utils/zod.js';

const nameBn = z.string().trim().min(1).max(60);
const nameEn = z.string().trim().max(60);

export const createCategorySchema = z.object({ nameBn, nameEn: nameEn.optional(), isActive: z.boolean().optional() }).strict();

export const updateCategorySchema = z
  .object({ nameBn, nameEn, isActive: z.boolean() })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');

export const reorderCategoriesSchema = z
  .object({ ids: z.array(objectId).min(1).max(200) })
  .strict()
  .refine((v) => new Set(v.ids).size === v.ids.length, { message: 'duplicate ids', path: ['ids'] });
