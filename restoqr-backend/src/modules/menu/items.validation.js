import { z } from 'zod';
import { objectId } from '../../utils/zod.js';
import { ALLERGENS } from '../../models/enums.js';
import { MAX_ITEM_PRICE } from '../../models/MenuItem.js';

const paisa = z.number().int().min(1).max(MAX_ITEM_PRICE);

export const imageSchema = z
  .object({
    publicId: z.string().min(1).max(200),
    url: z.string().url().max(500).startsWith('https://res.cloudinary.com/'),
    width: z.number().int().positive().max(10000),
    height: z.number().int().positive().max(10000),
    version: z.number().int().nonnegative().optional(),
  })
  .strict();

const variantSchema = z
  .object({
    id: objectId.optional(),
    name: z.string().trim().min(1).max(40),
    priceDelta: z.number().int().min(-MAX_ITEM_PRICE).max(MAX_ITEM_PRICE),
  })
  .strict();

const fields = {
  categoryId: objectId,
  nameBn: z.string().trim().min(1).max(80),
  nameEn: z.string().trim().max(80),
  descriptionBn: z.string().trim().max(500),
  price: paisa,
  image: imageSchema.nullable(),
  variants: z.array(variantSchema).max(10),
  isAvailable: z.boolean(),
  isActive: z.boolean(),
  prepTimeMin: z.number().int().min(0).max(180),
  stockQty: z.number().int().min(0).max(9999).nullable(),
  tags: z.array(z.string().trim().min(1).max(20)).max(8),
  allergens: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length).refine((a) => new Set(a).size === a.length, 'each allergen once'),
  sortOrder: z.number().int().min(0).max(100000),
};

export const createItemSchema = z
  .object({ ...fields, nameEn: fields.nameEn.optional(), descriptionBn: fields.descriptionBn.optional(), image: fields.image.optional(), variants: fields.variants.optional(), isAvailable: fields.isAvailable.optional(), isActive: fields.isActive.optional(), prepTimeMin: fields.prepTimeMin.optional(), tags: fields.tags.optional(), allergens: fields.allergens.optional(), stockQty: fields.stockQty.optional() })
  .omit({ sortOrder: true })
  .strict();

export const updateItemSchema = z
  .object(fields)
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'nothing to update');

export const availabilitySchema = z.object({ isAvailable: z.boolean() }).strict();

export const listItemsQuery = z.object({
  categoryId: objectId.optional(),
  active: z.enum(['true', 'false']).optional(),
  available: z.enum(['true', 'false']).optional(),
});
