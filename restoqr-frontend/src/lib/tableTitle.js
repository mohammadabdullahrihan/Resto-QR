import { TAKEAWAY_LABELS } from './enums.js';

/** True for the restaurant's takeaway link, which is a table of kind `takeaway` with one fixed name (D98). */
export const isTakeawayLabel = (label) => label === TAKEAWAY_LABELS[0];

/**
 * How a table is named on a staff screen: "টেবিল 5", but the takeaway link is just "টেকঅ্যাওয়ে", never "টেবিল টেকঅ্যাওয়ে".
 * `key` is the screen's own "table {{label}}" string.
 */
export const tableTitle = (t, key, label) => (isTakeawayLabel(label) ? label : t(key, { label }));
