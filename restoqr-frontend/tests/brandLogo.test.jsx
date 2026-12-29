import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '../src/i18n/index.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { mockApi } from './helpers/render.jsx';
import { makeSocket } from './waiterFixtures.js';
import fs from 'node:fs';
import path from 'node:path';

const socket = vi.hoisted(() => ({ current: null }));
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket.current, connectSocket: () => socket.current, disconnectSocket: () => {} }));

import { BrandLogo, BrandMark } from '../src/components/BrandLogo.jsx';
import StaffLayout from '../src/components/StaffLayout.jsx';
import LoginPage from '../src/features/auth/LoginPage.jsx';
import HomePage from '../src/features/marketing/HomePage.jsx';
import MarketingLayout from '../src/features/marketing/MarketingLayout.jsx';

const wrap = (ui, routes) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes ?? [{ path: '*', element: ui }], { initialEntries: ['/'] });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
};

const mountStaff = (role) => {
  useAuthStore.setState({ user: { id: 'u1', name: 'T', role }, accessToken: 'tok', status: 'authenticated', limited: null });
  return wrap(null, [{ element: <StaffLayout />, children: [{ path: '/', element: <p>page</p> }] }]);
};

const srcs = (container) => [...container.querySelectorAll('header img')].map((i) => i.getAttribute('src'));

beforeEach(() => {
  socket.current = makeSocket();
});

describe('the RestoQR logo files', () => {
  test.each(['restoqr-on-light', 'restoqr-on-dark', 'restoqr-mark-on-light', 'restoqr-mark-on-dark'])('%s.png ships in public/brand and is small', (name) => {
    const file = path.join(import.meta.dirname, '../public/brand', `${name}.png`);
    expect(fs.existsSync(file)).toBe(true);
    expect(fs.statSync(file).size).toBeLessThan(60_000);
  });

  test('the logo is two copies (light and dark surface), the wordmark named for screen readers and the mark decorative', () => {
    const { container } = render(
      <>
        <BrandLogo />
        <BrandMark />
      </>,
    );
    const imgs = [...container.querySelectorAll('img')];
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual([
      '/brand/restoqr-on-light.png',
      '/brand/restoqr-on-dark.png',
      '/brand/restoqr-mark-on-light.png',
      '/brand/restoqr-mark-on-dark.png',
    ]);
    expect(imgs.map((i) => i.getAttribute('alt'))).toEqual(['RestoQR', 'RestoQR', '', '']);
    expect(imgs.every((i) => i.hasAttribute('width') && i.hasAttribute('height'))).toBe(true); // no layout jump
    expect(imgs.filter((i) => i.className.includes('brand-on-light'))).toHaveLength(2);
    expect(imgs.filter((i) => i.className.includes('brand-on-dark'))).toHaveLength(2);
  });
});

describe('where the RestoQR logo shows', () => {
  test('public pages: the login screen and the home page carry it', async () => {
    mockApi({});
    useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null }); // signed out (the login page shows a skeleton while a session is being restored)
    const login = wrap(<LoginPage />);
    expect(await screen.findAllByRole('img', { name: 'RestoQR', hidden: true })).not.toHaveLength(0);
    login.unmount();
    const home = wrap(null, [{ element: <MarketingLayout />, children: [{ path: '/', element: <HomePage /> }] }]); // the header lives in the layout
    await waitFor(() => expect(home.container.querySelector('header img[src="/brand/restoqr-on-light.png"]')).not.toBeNull());
  });

  test('a restaurant without its own logo: its staff see the RestoQR logo', async () => {
    mockApi({ 'GET /restaurant': { restaurant: { name: 'Padmapar', logo: null } } });
    const { container } = mountStaff('waiter');
    await screen.findByText('page');
    await waitFor(() => expect(srcs(container)).toEqual(['/brand/restoqr-on-light.png', '/brand/restoqr-on-dark.png']));
  });

  test('a restaurant with its own logo: its staff see that logo and the restaurant name, and not the RestoQR logo', async () => {
    mockApi({ 'GET /restaurant': { restaurant: { name: 'Padmapar', logo: { url: 'https://res.cloudinary.com/x/logo.png', width: 120, height: 120 } } } });
    const { container } = mountStaff('cashier');
    await waitFor(() => expect(srcs(container)).toEqual(['https://res.cloudinary.com/x/logo.png']));
    expect(container.querySelector('header')).toHaveTextContent('Padmapar');
    expect(srcs(container).some((s) => s.startsWith('/brand/'))).toBe(false);
  });

  test('the super admin belongs to no restaurant: RestoQR logo, and no restaurant request is made', async () => {
    const api = mockApi({});
    const { container } = mountStaff('superadmin');
    await screen.findByText('page');
    expect(srcs(container)).toEqual(['/brand/restoqr-on-light.png', '/brand/restoqr-on-dark.png']);
    expect(api.mock.calls.filter(([u]) => String(u).includes('/restaurant'))).toHaveLength(0);
  });
});
