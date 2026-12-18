import mongoose from '../config/mongoose.js';
import { MAX_PAISA } from '../utils/money.js';

const isInt = { validator: Number.isInteger, message: '{PATH} must be an integer (paisa)' };

const variantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 40 },
    // Added to the base price; may be negative, but base + delta must stay ≥ 1 (checked in the service).
    priceDelta: { type: Number, required: true, validate: isInt, min: -MAX_PAISA, max: MAX_PAISA },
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
    // Integer paisa. 1 ≤ price ≤ MAX_PAISA (10,000,000 = ৳100,000).
    price: { type: Number, required: true, validate: isInt, min: 1, max: MAX_PAISA },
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
    sortOrder: { type: Number, default: 0, validate: Number.isInteger },
  },
  { timestamps: true },
);

menuItemSchema.index({ restaurantId: 1, categoryId: 1, sortOrder: 1 });
menuItemSchema.index({ restaurantId: 1, isActive: 1, isAvailable: 1 });

export const MenuItem = mongoose.model('MenuItem', menuItemSchema);
