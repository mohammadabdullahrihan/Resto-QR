import { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { queryClient } from '../lib/queryClient.js';
import { initTheme } from '../lib/theme.js';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { ToastViewport } from '../components/ui/index.js';

export default function App() {
  useEffect(() => {
    initTheme();
    // A customer's phone has no staff session to restore: skip the refresh call and the auth code entirely.
    if (window.location.pathname.startsWith('/r/')) useAuthStore.getState().clear();
    else import('../lib/auth.js').then((m) => m.bootstrapSession());
  }, []);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <ToastViewport />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
