import mongoose from '../config/mongoose.js';

// The website's time-limited offer (docs/05_Schema.md 2.13d, D63). Platform data, not tenant data: no restaurantId, one document
// (key 'main') that the super admin switches on and off. Money is integer paisa. The public site only ever sees it through
// toPublicOffer, and only while it is active AND its end time is in the future: the end is a fixed instant, never a timer that restarts.
const siteOfferSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'main', unique: true, immutable: true },
    active: { type: Boolean, default: false },
    regularPaisa: { type: Number, required: true, min: 100, max: 10_000_000, validate: Number.isInteger },
    offerPaisa: { type: Number, required: true, min: 100, max: 10_000_000, validate: Number.isInteger },
    endsAt: { type: Date, required: true },
    labelBn: { type: String, trim: true, maxlength: 60 },
    labelEn: { type: String, trim: true, maxlength: 60 },
    startedAt: Date,
    endedAt: Date,
  },
  { timestamps: true },
);

export const SiteOffer = mongoose.model('SiteOffer', siteOfferSchema);
