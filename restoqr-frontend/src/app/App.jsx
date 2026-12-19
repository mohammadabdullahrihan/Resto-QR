import { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes.jsx';
import { bootstrapSession } from '../lib/auth.js';
import { queryClient } from '../lib/queryClient.js';
import { initTheme } from '../lib/theme.js';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { ToastViewport } from '../components/ui/index.js';

export default function App() {
  useEffect(() => {
    initTheme();
    bootstrapSession();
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
