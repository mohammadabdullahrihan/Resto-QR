import { Inquiry } from '../../models/Inquiry.js';
import { INQUIRY_STATUS } from '../../models/enums.js';
import { notFound } from '../../utils/errors.js';

const DEDUPE_MS = 10 * 60_000;

/**
 * Store a contact-form message. Returns nothing: the caller always answers the same, so a visitor (or a bot) learns nothing.
 * - The hidden `website` field is a trap: a bot fills it, a person never sees it. Filled means "pretend it worked, store nothing".
 * - The same phone with the same message within 10 minutes is stored once (a double click or a retry).
 */
export async function submitInquiry(body) {
  if (body.website) return;
  const { website, ...fields } = body; // eslint-disable-line no-unused-vars
  const since = new Date(Date.now() - DEDUPE_MS);
  const twin = await Inquiry.exists({ phone: fields.phone, message: fields.message, createdAt: { $gte: since } });
  if (twin) return;
  await Inquiry.create(fields);
}

/** Newest first, optionally one status; `counts` are over everything (they feed the badge and the tabs). */
export async function listInquiries({ status, limit, cursor }) {
  const filter = { ...(status ? { status } : {}), ...(cursor ? { _id: { $lt: cursor } } : {}) };
  const rows = await Inquiry.find(filter)
    .sort({ _id: -1 })
    .limit(limit + 1);
  const items = rows.slice(0, limit);
  const grouped = await Inquiry.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
  const counts = Object.fromEntries(INQUIRY_STATUS.map((s) => [s, 0]));
  for (const g of grouped) if (g._id in counts) counts[g._id] = g.n;
  return { items, nextCursor: rows.length > limit ? String(items[items.length - 1]._id) : null, counts };
}

/** Move an inquiry between new, read and handled; the times follow the status (new clears both). */
export async function setInquiryStatus(id, status) {
  const inquiry = await Inquiry.findById(id);
  if (!inquiry) throw notFound();
  const now = new Date();
  inquiry.status = status;
  if (status === 'new') {
    inquiry.readAt = undefined;
    inquiry.handledAt = undefined;
  } else {
    inquiry.readAt = inquiry.readAt ?? now;
    inquiry.handledAt = status === 'handled' ? (inquiry.handledAt ?? now) : undefined;
  }
  await inquiry.save();
  return inquiry;
}
