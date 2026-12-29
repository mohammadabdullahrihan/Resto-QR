import { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, useRoutes } from 'react-router-dom';
import { customerRoutes } from '../features/customer/routes.jsx';
import { useAuthStore } from '../stores/authStore.js';
import { queryClient } from '../lib/queryClient.js';
import { initTheme } from '../lib/theme.js';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { ToastViewport } from '../components/ui/index.js';

// The guest's app (a table QR opens /r/<slug>/t/<token>): the same screens as the full app, but behind the plain `BrowserRouter`
// instead of the data router (`createBrowserRouter`), which costs about 16 kB gzip more and brings nothing the guest screens use.
// main.jsx loads this file for /r/... and app/App.jsx for everything else, so a guest never downloads the staff, public or admin routes.
// The file name starts with "Customer" on purpose: scripts/check-bundle.mjs counts such chunks as the guest's first load.

/** A guest address we do not know (the guest app has no other page): load it the ordinary way, with the full app. */
function LeaveGuestApp() {
  useEffect(() => {
    window.location.replace(window.location.href);
  }, []);
  return null;
}

function GuestRoutes() {
  // The data router's `errorElement` does not exist here; the boundary around everything shows the same "try again" card.
  return useRoutes([...customerRoutes, { path: '*', element: <LeaveGuestApp /> }]);
}

export default function CustomerApp() {
  useEffect(() => {
    initTheme();
    useAuthStore.getState().clear(); // a guest's phone has no staff session to restore
  }, []);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <GuestRoutes />
        </BrowserRouter>
        <ToastViewport />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
