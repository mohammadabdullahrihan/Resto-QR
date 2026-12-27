import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api.js';

// "Look inside one restaurant" (D59): read-only GETs under /super/restaurants/:id/view. Query keys start with ['super', 'view', id].
const qs = (params = {}) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : '';
};

/** One read of one restaurant: `path` is overview | menu | tables | staff | reports/sales | reports/top-items. */
export const useView = (id, path, params) =>
  useQuery({ queryKey: ['super', 'view', id, path, params ?? null], queryFn: () => api(`/super/restaurants/${id}/view/${path}${qs(params)}`) });

/** A cursor-paged list (refunds, audit): `data.pages[].items`. */
export const useViewPages = (id, path, params) =>
  useInfiniteQuery({
    queryKey: ['super', 'view', id, path, 'pages', params ?? null],
    queryFn: ({ pageParam }) => api(`/super/restaurants/${id}/view/${path}${qs({ ...params, limit: 30, cursor: pageParam })}`),
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
