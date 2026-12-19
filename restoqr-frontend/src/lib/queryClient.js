import { QueryClient } from '@tanstack/react-query';

// One shared client, so non-React code (logout, the socket) can clear or invalidate the cache.
// Query-key convention: [area, ...params], e.g. ['orders', { status }], ['menu'], ['sessions'].
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      // A 4xx will not get better by asking again; network blips and 5xx get two more tries.
      retry: (count, err) => !(err?.status >= 400 && err?.status < 500) && count < 2,
    },
  },
});
