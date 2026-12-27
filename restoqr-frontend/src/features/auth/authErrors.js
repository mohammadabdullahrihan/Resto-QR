import { errorCode, errorMessage } from '../../lib/errors.js';

/**
 * The messages for the Google and email-link sign-in codes live in the lazily loaded "auth" strings (auth.errors.*), not in the
 * shared "errors" strings, because the customer's first load carries the shared ones and only these two screens need these.
 * Any other code falls back to the shared mapping.
 */
export const authErrorMessage = (t, err) => t(`auth.errors.${errorCode(err)}`, { defaultValue: errorMessage(t, err) });
