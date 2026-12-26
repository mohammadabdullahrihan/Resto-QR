import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.js';

// Platform (superadmin) endpoints. Query keys start with the area name: ['super', ...].
const LIMIT = 50;

export const superKeys = {
  list: ['super', 'restaurants'],
  one: (id) => ['super', 'restaurant', id],
};

/** Restaurants, newest first, cursor-paged: { items, nextCursor } per page. */
export const useRestaurants = () =>
  useInfiniteQuery({
    queryKey: superKeys.list,
    queryFn: ({ pageParam }) => api(`/super/restaurants?limit=${LIMIT}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

/** One restaurant with its user/table counts: { restaurant, counts }. */
export const useRestaurant = (id) => useQuery({ queryKey: superKeys.one(id), queryFn: () => api(`/super/restaurants/${id}`) });

/** Restaurant + first owner in one request. Resolves to { restaurant, owner, temporaryPassword }: the password exists only in this response. */
export function useCreateRestaurant() {
  const qc = useQueryClient();
  return useMutation({
    gcTime: 0, // the temporary password in the response must not linger in the mutation cache
    mutationFn: (body) => api('/super/restaurants', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: superKeys.list }),
  });
}

/** Suspend or reactivate. The server answers with the updated restaurant. */
export function useSetSuspended() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, suspended }) => api(`/super/restaurants/${id}/${suspended ? 'suspend' : 'unsuspend'}`, { method: 'PATCH' }),
    onSuccess: ({ restaurant }) => {
      qc.invalidateQueries({ queryKey: superKeys.list });
      qc.invalidateQueries({ queryKey: superKeys.one(restaurant.id) });
    },
  });
}

// ---- S4 inquiries (D43): the contact-form inbox. Keys start with ['super', 'inquiries'] so one invalidate refreshes the list, the tab counts and the nav badge.
export const inquiryKeys = {
  all: ['super', 'inquiries'],
  list: (status) => ['super', 'inquiries', 'list', status ?? 'all'],
  counts: ['super', 'inquiries', 'counts'],
};

/** Inquiries of one status (`undefined` = all), newest first, cursor-paged: { items, nextCursor, counts } per page. */
export const useInquiries = (status) =>
  useInfiniteQuery({
    queryKey: inquiryKeys.list(status),
    queryFn: ({ pageParam }) => api(`/super/inquiries?limit=${LIMIT}${status ? `&status=${status}` : ''}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`),
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

/** { new, read, handled } for the tabs and the nav badge: one cheap request (limit 1) that only needs the counts. Re-checked every minute. */
export const useInquiryCounts = () =>
  useQuery({
    queryKey: inquiryKeys.counts,
    queryFn: () => api('/super/inquiries?limit=1'),
    select: (res) => res.counts,
    refetchInterval: 60_000,
  });

/** Change one inquiry's status. Resolves to { inquiry }; the lists and counts are refetched. */
export function useSetInquiryStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }) => api(`/super/inquiries/${id}`, { method: 'PATCH', body: { status } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: inquiryKeys.all }),
  });
}
