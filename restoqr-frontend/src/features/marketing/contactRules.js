// The contact form's limits (docs/02 §4.0 H6): the same as the server's, checked in the browser first.

export const MESSAGE_MAX = 1000;

/** The problem of each field, as the key of its message under `marketing.contact.form.errors`; a field without a problem is absent. */
export function validateContact(v) {
  const out = {};
  const name = v.name.trim();
  if (name.length < 2) out.name = 'name';
  else if (name.length > 80) out.name = 'nameLong';
  if (!/^\d{8,15}$/.test(v.phone.replace(/[\s+\-()]/g, ''))) out.phone = 'phone';
  const email = v.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) out.email = 'email';
  else if (email.length > 120) out.email = 'emailLong';
  if (v.restaurantName.trim().length > 80) out.restaurantName = 'restaurantLong';
  const message = v.message.trim();
  if (message.length < 10) out.message = 'messageShort';
  else if (message.length > MESSAGE_MAX) out.message = 'messageLong';
  return out;
}

