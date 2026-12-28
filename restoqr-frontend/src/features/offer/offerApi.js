import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, publicApi } from '../../lib/api.js';

// The website's time-limited offer (D63). Public read for the site, superadmin read/write for the dashboard.
export const offerKeys = { public: ['offer', 'public'], super: ['super', 'offer'] };

/**
 * The running offer for the public website, or null. `offsetMs` = the server's clock minus this device's clock, so the countdown follows the
 * server and a phone with a wrong clock still counts down to the real end.
 */
export function usePublicOffer() {
  const q = useQuery({
    queryKey: offerKeys.public,
    queryFn: async () => {
      const body = await publicApi('/public/offer');
      return { offer: body.offer ?? null, offsetMs: Date.parse(body.serverNow) - Date.now() };
    },
    staleTime: 30_000,
    refetchInterval: 120_000,
    retry: 1,
  });
  return { offer: q.data?.offer ?? null, offsetMs: Number.isFinite(q.data?.offsetMs) ? q.data.offsetMs : 0 };
}

/** The offer as the super admin sees it ({ offer } with `active`/`running`), or { offer: null } when none was ever made. */
export const useSuperOffer = () => useQuery({ queryKey: offerKeys.super, queryFn: () => api('/super/offer') });

const refresh = (qc) => {
  qc.invalidateQueries({ queryKey: offerKeys.super });
  qc.invalidateQueries({ queryKey: offerKeys.public });
};

export function useSaveOffer() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (body) => api('/super/offer', { method: 'PUT', body }), onSuccess: () => refresh(qc) });
}

export function useEndOffer() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => api('/super/offer', { method: 'DELETE' }), onSuccess: () => refresh(qc) });
}
