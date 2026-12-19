import { configure, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../src/i18n/index.js';
import { opsRoutes } from '../src/features/admin/ops/routes.jsx';
import { adminRoutes } from '../src/features/admin/routes.jsx';
import { useAuthStore } from '../src/stores/authStore.js';
import { mockApi } from './helpers/render.jsx';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });
const t = i18n.t.bind(i18n);

vi.mock('../src/lib/socket.js', () => {
  const socket = { on: () => {}, off: () => {} };
  return { getSocket: () => socket, connectSocket: () => socket, disconnectSocket: () => {} };
});

function visit(path, role, tree = [{ path: '/admin', children: opsRoutes }]) {
  useAuthStore.setState({ user: { id: 'u1', name: 'T', role }, accessToken: 'tok', status: 'authenticated', limited: null });
  mockApi({
    'GET /users': { items: [], nextCursor: null },
    'GET /restaurant': { restaurant: { id: 'r', name: 'R', slug: 'r', logo: null, vatPercent: 0, serviceChargePercent: 0, phone: null, address: null, settings: { requireWaiterConfirm: true, ordersEnabled: true } } },
    'GET /refunds': { items: [], nextCursor: null },
    'GET /refunds/approvers': { items: [] },
    'GET /audit': { items: [], nextCursor: null },
    'GET /users/:id': { items: [] },
  });
  const router = createMemoryRouter(
    [...tree, { path: '/login', element: <p>login page</p> }, { path: '/staff/waiter', element: <p>waiter home</p> }],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe('ops routes and role gating', () => {
  test.each(['/admin/staff', '/admin/settings'])('%s is owner-only: a manager is sent back to the admin home', async (path) => {
    const router = visit(path, 'manager');
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
  });

  test('an owner reaches the staff screen', async () => {
    visit('/admin/staff', 'owner');
    expect(await screen.findByRole('heading', { name: t('ops.staff.title') })).toBeInTheDocument();
  });

  test.each([
    ['/admin/refunds', 'ops.refunds.title'],
    ['/admin/audit', 'ops.audit.title'],
  ])('a manager reaches %s', async (path, key) => {
    visit(path, 'manager');
    expect(await screen.findByRole('heading', { name: t(key) })).toBeInTheDocument();
  });

  test('a waiter is not let into any ops screen (the /admin shell guards them)', async () => {
    const router = visit('/admin/refunds', 'waiter', adminRoutes);
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/staff/waiter'));
  });
});
