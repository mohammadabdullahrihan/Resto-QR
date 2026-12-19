import { isNetworkError } from '../../lib/errors.js';

/** True when the query is waiting for a connection, or failed because there is none. */
export const isOffline = (query) => query.fetchStatus === 'paused' || (query.isError && isNetworkError(query.error));
