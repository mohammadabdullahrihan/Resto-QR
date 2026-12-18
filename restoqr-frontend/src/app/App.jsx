import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes.jsx';
import { bootstrapSession } from '../lib/auth.js';
import { useSyncTriggers } from '../lib/syncQueue.js';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 2, refetchOnWindowFocus: true },
  },
});

export default function App() {
  useEffect(() => {
    bootstrapSession();
  }, []);
  useSyncTriggers();

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
