import mongoose from '../config/mongoose.js';

// A guest's rating of one order (D94): 1-5 stars and an optional short comment. One per order. It carries no name, phone,
// address or IP: the guest is anonymous, and only the owner/manager read it. Never routed to Google or any review site.
const isInt = { validator: Number.isInteger, message: '{PATH} must be an integer' };

const feedbackSchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    tableId: { type: mongoose.Schema.Types.ObjectId, ref: 'Table', required: true },
    orderNo: { type: Number, required: true, min: 1, validate: isInt },
    tableLabel: { type: String, maxlength: 40 }, // a copy taken when it was given, so a later table rename does not rewrite history
    rating: { type: Number, required: true, min: 1, max: 5, validate: isInt },
    comment: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

feedbackSchema.index({ restaurantId: 1, orderId: 1 }, { unique: true }); // one per order: the retry of a tap is the same row
feedbackSchema.index({ restaurantId: 1, createdAt: -1 });

export const Feedback = mongoose.model('Feedback', feedbackSchema);
