import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '../src/i18n/index.js';
import { ToastViewport, useToastStore } from '../src/components/ui/index.js';
import { useAuthStore } from '../src/stores/authStore.js';

/** Data-router render (useBlocker needs one): `routes` = [{ path, element }], starting at `route`. */
export function renderRoutes(routes, { route, user = { role: 'manager' } } = {}) {
  localStorage.setItem('lang', 'bn');
  useToastStore.getState().clear();
  if (user) useAuthStore.setState({ user: { id: 'u1', name: 'T', ...user }, accessToken: 't', status: 'authenticated', limited: null });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const utils = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
      <ToastViewport />
    </QueryClientProvider>,
  );
  return { ...utils, router, client };
}
