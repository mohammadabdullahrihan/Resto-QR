import { ApiError } from './api.js';

// docs/02 §2.5: every server error becomes a message in the user's language. Components call
// errorMessage(t, err) and never show err.message (English, for developers) or a raw code.
export const errorCode = (err) => (err instanceof ApiError ? err.code : err?.code) ?? 'INTERNAL';
export const isNetworkError = (err) => errorCode(err) === 'NETWORK';

export function errorMessage(t, err) {
  const code = errorCode(err);
  return t(`errors.${code}`, { defaultValue: t('errors.default') });
}

/** Zod issues from a VALIDATION_ERROR → { fieldPath: message } for field-level display. */
export function fieldErrors(err) {
  if (errorCode(err) !== 'VALIDATION_ERROR' || !Array.isArray(err.details)) return {};
  return Object.fromEntries(err.details.filter((d) => d?.path).map((d) => [String(d.path), d.message]));
}
