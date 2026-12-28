// The audit log shows what changed in plain words, never as raw data (D82): a person who runs a restaurant must be able to read it.
// `rowsOf(before, after)` turns the two stored snapshots into labelled lines; the page translates the labels and values.

const MONEY = /^(amount|price|total|subtotal|fee|vat|serviceCharge|offerPaisa|regularPaisa|refundedAmount|tendered|change)$|Paisa$/;
const DATE = /(At|Until|Date)$/;
// Internal ids and who-did-it plumbing: meaningless to a restaurant owner, so never shown.
const HIDDEN = /^(_id|id|__v|restaurantId|groupId|decidedBy|decidedVia|requestedBy|createdBy|updatedBy|hash|pinHash|passwordHash|token)$|Ids?$/;

/** The kind of a value, so the page knows how to write it. */
export function kindOf(key, value) {
  if (value === null || value === undefined) return 'empty';
  if (typeof value === 'boolean') return 'bool';
  if (typeof value === 'number' && MONEY.test(key)) return 'money';
  if (typeof value === 'string' && (DATE.test(key) || /^\d{4}-\d{2}-\d{2}T/.test(value))) return 'date';
  if (Array.isArray(value)) return 'list';
  if (typeof value === 'object') return /^\d{4}-\d{2}-\d{2}T/.test(String(value.$date ?? '')) ? 'date' : 'object';
  return typeof value === 'number' ? 'number' : 'text';
}

/** The fields worth showing, in the order they first appear: [{ key, before, after }]. Ids and plumbing are left out. */
export function rowsOf(before, after) {
  const b = before && typeof before === 'object' && !Array.isArray(before) ? before : {};
  const a = after && typeof after === 'object' && !Array.isArray(after) ? after : {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => !HIDDEN.test(k));
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  // A field that did not change (the offer's regular price stays) is only noise next to the one that did.
  const changed = keys.filter((k) => !(k in b && k in a && same(b[k], a[k])));
  return (changed.length ? changed : keys).map((key) => ({ key, before: b[key], after: a[key], hasBefore: key in b, hasAfter: key in a }));
}

/** "costPerPlate" -> "cost per plate": the last resort for a field nobody wrote a label for. */
export const humanize = (key) =>
  String(key)
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_.]+/g, ' ')
    .toLowerCase();
