import { useQuery } from '@tanstack/react-query';
import { publicApi } from '../../lib/api.js';
import { isNetworkError, errorCode } from '../../lib/errors.js';
import { clearMenuCache, clearSessionToken, getSessionToken, getVisitor, readMenuCache, setSessionToken, setVisitor, writeMenuCache } from './session.js';

// Only the QR entry lives here: it is the one call the guest's first screen needs. The order, tracking and call hooks are in orderApi.js
// (loaded with the cart, the tracking page and the call button), so the mutation code stays out of the first load.

/**
 * QR entry: the restaurant, the table and the menu, plus a table session token that is kept in
 * sessionStorage. When the phone is offline the last good copy of the menu (localStorage) is returned
 * with `fromCache: true`, so the menu still opens and the screen can say that ordering is off.
 */
export function useEntry(slug, qrToken) {
  return useQuery({
    queryKey: ['menu', 'public', slug, qrToken],
    staleTime: 60_000,
    refetchOnReconnect: 'always',
    // While showing the cached copy, keep trying to get back online.
    refetchInterval: (query) => (query.state.data?.fromCache ? 15_000 : false),
    queryFn: async () => {
      try {
        const visitor = getVisitor(slug, qrToken);
        const data = await publicApi(`/public/r/${encodeURIComponent(slug)}/t/${encodeURIComponent(qrToken)}${visitor ? `?visitor=${encodeURIComponent(visitor)}` : ''}`, { token: getSessionToken(slug, qrToken) ?? undefined });
        const { sessionToken, visitor: given, ...entry } = data;
        if (given) setVisitor(slug, qrToken, given); // takeaway link only
        // null = "the session you sent is still valid": keep using it.
        if (sessionToken) setSessionToken(slug, qrToken, sessionToken);
        writeMenuCache(slug, qrToken, entry);
        return { ...entry, fromCache: false };
      } catch (err) {
        if (isNetworkError(err)) {
          const cached = readMenuCache(slug, qrToken);
          if (cached) return { ...cached, fromCache: true };
        }
        // A QR that no longer works must not keep serving a stale menu or a dead session.
        if (['NOT_FOUND', 'ACCOUNT_SUSPENDED'].includes(errorCode(err))) {
          clearSessionToken(slug, qrToken);
          clearMenuCache(slug, qrToken);
        }
        throw err;
      }
    },
  });
}
