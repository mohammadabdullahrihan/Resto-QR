import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { useAuthStore } from '../stores/authStore.js';

/**
 * The signed-in restaurant's name and own logo, for the staff header. Every staff role may read GET /restaurant. The query key
 * starts with 'restaurant', so saving the logo in Settings (which invalidates ['restaurant']) refreshes the header too.
 * A super admin belongs to no restaurant, and until it loads (or when offline) the RestoQR logo stands in.
 */
export function useRestaurantBrand() {
  const role = useAuthStore((s) => s.user?.role);
  const { data } = useQuery({
    queryKey: ['restaurant', 'brand'],
    queryFn: () => api('/restaurant').then((r) => r.restaurant),
    enabled: Boolean(role) && role !== 'superadmin',
    staleTime: 5 * 60_000,
    select: (r) => ({ name: r.name, logo: r.logo ?? null }),
  });
  return data ?? { name: null, logo: null };
}
