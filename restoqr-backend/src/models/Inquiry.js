import mongoose from '../config/mongoose.js';
import { INQUIRY_STATUS } from './enums.js';

// A message typed into the public contact form, or the lead a visitor leaves when they open the site chat (D79) (docs/05_Schema.md 2.13c). Platform data, not tenant data: there is no
// restaurantId, and only the super admin reads it. It holds personal data the visitor typed, so it is never logged and
// never returned by a public route (DTO: toInquiry).
const inquirySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    phone: { type: String, required: true, trim: true, match: /^\d{8,15}$/ },
    email: { type: String, trim: true, lowercase: true, maxlength: 120 },
    restaurantName: { type: String, trim: true, maxlength: 80 },
    message: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    lang: { type: String, enum: ['bn', 'en'], default: 'bn' },
    // Where it came from: the contact form or the site chat (D79; the chat writes the message `Chat started`).
    source: { type: String, enum: ['contact', 'chat'], default: 'contact' },
    status: { type: String, enum: INQUIRY_STATUS, default: 'new' },
    readAt: Date,
    handledAt: Date,
  },
  { timestamps: true },
);

inquirySchema.index({ status: 1, createdAt: -1 });
inquirySchema.index({ createdAt: -1 });

export const Inquiry = mongoose.model('Inquiry', inquirySchema);
