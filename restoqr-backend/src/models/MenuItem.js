import mongoose from '../config/mongoose.js';
import { ALLERGENS } from './enums.js';

/** Upper bound for one menu price or price+variant: ৳1,00,000 in paisa (05 §2.7). */
export const MAX_ITEM_PRICE = 10_000_000;

const isInt = { validator: Number.isInteger, message: '{PATH} must be an integer (paisa)' };

const variantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 40 },
    // Added to the base price; may be negative, but base + delta must stay ≥ 1 (checked in the service).
    priceDelta: { type: Number, required: true, validate: isInt, min: -MAX_ITEM_PRICE, max: MAX_ITEM_PRICE },
  },
  { _id: true },
);

const menuItemSchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
    nameBn: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    nameEn: { type: String, trim: true, maxlength: 80 },
    descriptionBn: { type: String, trim: true, maxlength: 500 },
    // Integer paisa. 1 ≤ price ≤ MAX_ITEM_PRICE.
    price: { type: Number, required: true, validate: isInt, min: 1, max: MAX_ITEM_PRICE },
    image: { publicId: String, url: String, width: Number, height: Number, version: Number },
    variants: {
      type: [variantSchema],
      validate: { validator: (v) => v.length <= 10, message: 'at most 10 variants' },
    },
    isAvailable: { type: Boolean, default: true }, // "sold out" toggle
    isActive: { type: Boolean, default: true }, // soft delete: kept when orders reference it
    prepTimeMin: { type: Number, min: 0, max: 180, validate: isInt },
    tags: {
      type: [{ type: String, trim: true, maxlength: 20 }],
      validate: { validator: (v) => v.length <= 8, message: 'at most 8 tags' },
    },
    stockQty: { type: Number, min: 0, max: 9999, validate: { validator: (v) => v == null || Number.isInteger(v), message: 'stockQty must be an integer' }, default: null }, // how many are left, or null = not counted (D95)
    allergens: { type: [{ type: String, enum: ALLERGENS }], default: [] }, // what the dish contains that guests ask about (D93); `tags` stays free text
    sortOrder: { type: Number, default: 0, validate: Number.isInteger },
  },
  { timestamps: true },
);

menuItemSchema.index({ restaurantId: 1, categoryId: 1, sortOrder: 1 });
menuItemSchema.index({ restaurantId: 1, isActive: 1, isAvailable: 1 });

export const MenuItem = mongoose.model('MenuItem', menuItemSchema);
