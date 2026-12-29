import { render, screen } from '@testing-library/react';
import { mockApi } from './helpers/render.jsx';
import { BASE, entryBody, resetCustomer } from './customerHarness.jsx';
import { useAuthStore } from '../src/stores/authStore.js';

// The guest app (main.jsx loads it for /r/...): the same screens as the full app behind the plain BrowserRouter, with its own
// providers. The full app's routes (public site, sign-in, staff) are not part of it, which is what keeps the guest's first load small.
const ENTRY = 'GET /public/r/:slug/t/:qr';

beforeEach(resetCustomer);

test('a table QR opens the menu through the guest app, signed out and without the staff session restore', async () => {
  window.history.pushState({}, '', BASE);
  useAuthStore.setState({ user: { id: 'u1', role: 'waiter' }, accessToken: 'leftover', status: 'authenticated' }); // nothing of a previous staff session may linger
  mockApi({ [ENTRY]: entryBody() });
  const { default: CustomerApp } = await import('../src/app/CustomerApp.jsx');
  render(<CustomerApp />);
  expect(await screen.findByText('কাচ্চি বিরিয়ানি')).toBeInTheDocument();
  expect(screen.getByText('ডেমো রেস্টুরেন্ট')).toBeInTheDocument();
  expect(useAuthStore.getState().user).toBeNull();
  expect(useAuthStore.getState().accessToken).toBeNull();
});

test('the guest app does not carry the other routes: the full app (and so the data router) is a separate file', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync('src/app/CustomerApp.jsx', 'utf8'); // tests run from the frontend folder
  const imports = src.split('\n').filter((l) => l.startsWith('import ')).join('\n'); // comments may name them; imports may not
  expect(imports).not.toMatch(/\.\/routes\.jsx/); // the full route table
  expect(imports).not.toMatch(/createBrowserRouter|RouterProvider/);
  expect(imports).not.toMatch(/marketing|features\/(admin|staff|super|auth)/);
});
