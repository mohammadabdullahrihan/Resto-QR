import { SiteOffer } from '../../models/SiteOffer.js';
import { AuditLog } from '../../models/AuditLog.js';
import { notFound } from '../../utils/errors.js';

const KEY = 'main';
const snap = (o) => (o ? { active: o.active, regularPaisa: o.regularPaisa, offerPaisa: o.offerPaisa, endsAt: o.endsAt, labelBn: o.labelBn ?? null, labelEn: o.labelEn ?? null } : null);

/** An offer counts only while it is switched on AND its fixed end is still ahead. */
export const isRunning = (o, now = new Date()) => Boolean(o && o.active && o.endsAt > now);

export const getOffer = () => SiteOffer.findOne({ key: KEY });

/** What the public website may show: the running offer or null. */
export async function getRunningOffer(now = new Date()) {
  const o = await getOffer();
  return isRunning(o, now) ? o : null;
}

/** Start (or change) the offer. Every change is audited with before and after, so an offer that keeps being "extended" leaves a trail. */
export async function setOffer(actor, input, ip) {
  const before = await getOffer();
  const now = new Date();
  const $set = {
    active: true,
    regularPaisa: input.regularPaisa,
    offerPaisa: input.offerPaisa,
    endsAt: input.endsAt,
    startedAt: isRunning(before, now) ? before.startedAt : now,
  };
  const $unset = { endedAt: '' };
  for (const k of ['labelBn', 'labelEn']) {
    if (input[k]) $set[k] = input[k];
    else $unset[k] = ''; // a label left empty clears the old one
  }
  const offer = await SiteOffer.findOneAndUpdate({ key: KEY }, { $set, $unset }, { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true });
  await AuditLog.create({ restaurantId: null, actorId: actor.id, action: 'offer.set', entity: 'offer', entityId: offer._id, before: snap(before), after: snap(offer), ip });
  return offer;
}

/** Stop the offer now. Idempotent: ending an offer that is already off changes nothing. */
export async function endOffer(actor, ip) {
  const before = await getOffer();
  if (!before) throw notFound();
  if (!before.active) return before;
  const offer = await SiteOffer.findOneAndUpdate({ key: KEY }, { $set: { active: false, endedAt: new Date() } }, { new: true });
  await AuditLog.create({ restaurantId: null, actorId: actor.id, action: 'offer.end', entity: 'offer', entityId: offer._id, before: snap(before), after: snap(offer), ip });
  return offer;
}
