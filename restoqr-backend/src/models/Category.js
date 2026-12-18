import mongoose from '../config/mongoose.js';

const categorySchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    nameBn: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
    nameEn: { type: String, trim: true, maxlength: 60 },
    sortOrder: { type: Number, default: 0, validate: Number.isInteger },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

categorySchema.index({ restaurantId: 1, sortOrder: 1 });
categorySchema.index({ restaurantId: 1, nameBn: 1 }, { unique: true });

export const Category = mongoose.model('Category', categorySchema);
