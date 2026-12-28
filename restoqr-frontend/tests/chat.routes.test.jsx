import { render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { mockApi } from './helpers/render.jsx';

// D79: the chat belongs to the public marketing pages only. It is loaded after the page is idle, and never on the guest menu (/r/…),
// the sign-in pages, or the staff, admin and super apps.
vi.setConfig({ testTimeout: 30000 });

async function open(path) {
  vi.resetModules();
  localStorage.setItem('lang', 'bn');
  vi.unstubAllEnvs();
  vi.stubEnv('VITE_CONTACT_PHONE', '8801700000000');
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  window.scrollTo = vi.fn();
  window.history.pushState({}, '', path);
  mockApi({ 'GET /public/offer': { offer: null, serverNow: new Date().toISOString() } });
  await (await import('../src/i18n/index.js')).i18nReady;
  const { router } = await import('../src/app/routes.jsx');
  const { queryClient } = await import('../src/lib/queryClient.js');
  const { useAuthStore } = await import('../src/stores/authStore.js');
  useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.removeItem('lang');
});

test('a public marketing page gets the chat button, once the page is idle', async () => {
  await open('/pricing');
  await screen.findByRole('heading', { level: 1, name: /একটাই দাম/ });
  expect(await screen.findByRole('button', { name: 'চ্যাট খুলুন' }, { timeout: 8000 })).toBeInTheDocument();
});

test('the guest menu route (/r/…) never loads it', async () => {
  await open('/r/demo/t/some-token');
  await new Promise((r) => setTimeout(r, 2500)); // longer than the idle delay
  expect(screen.queryByRole('button', { name: /চ্যাট খুলুন/ })).not.toBeInTheDocument();
});

test('the sign-in page never loads it', async () => {
  await open('/login');
  await waitFor(() => expect(document.querySelector('form, main')).not.toBeNull());
  await new Promise((r) => setTimeout(r, 2500));
  expect(screen.queryByRole('button', { name: /চ্যাট খুলুন/ })).not.toBeInTheDocument();
});
