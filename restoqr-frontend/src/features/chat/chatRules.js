import { validateContact } from '../marketing/contactRules.js';

// The chat's limits (docs/02 H11). The start form checks name and phone with the contact form's own rules (so the two can never drift),
// the composer takes 2-500 characters, and only the last six turns go to the server.

export const MESSAGE_MIN = 2;
export const MESSAGE_MAX = 500;
export const COUNTER_FROM = 400;
export const HISTORY_TURNS = 6;

/** The problem of the name and phone fields as the key of their message under `chat.start.errors` (absent = fine). */
export function validateStart({ name, phone }) {
  const found = validateContact({ name, phone, email: '', restaurantName: '', message: '0123456789' });
  const out = {};
  if (found.name) out.name = found.name;
  if (found.phone) out.phone = found.phone;
  return out;
}

/** The first word of the name, for the greeting. */
export const firstName = (name) => name.trim().split(/\s+/)[0] ?? '';
