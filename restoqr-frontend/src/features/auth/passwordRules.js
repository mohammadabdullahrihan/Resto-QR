// Mirrors the server rule (restoqr-backend/src/utils/zod.js `newPassword`): >= 10 characters, <= 72 BYTES (bcrypt).
export const MIN_PASSWORD = 10;
const MAX_BYTES = 72;
const bytes = (s) => new TextEncoder().encode(s).length;

/** → { field: i18nKey } for the three fields (empty = valid). */
export function validatePasswords({ current, next, confirm }) {
  const errors = {};
  if (!current) errors.current = 'common.required';
  if (next.length < MIN_PASSWORD) errors.next = 'auth.changePassword.tooShort';
  else if (bytes(next) > MAX_BYTES) errors.next = 'auth.changePassword.tooLong';
  else if (next === current) errors.next = 'auth.changePassword.sameAsCurrent';
  if (confirm !== next) errors.confirm = 'auth.changePassword.mismatch';
  return errors;
}
