import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { useAuthStore } from '../src/stores/authStore.js';

// US-H1..H4 (docs/02 §4.0): the short public home at "/". What a visitor can read, how they reach login and the full pages, who never sees it.
// The other pages, the navigation and the language are in publicSite.test.jsx, the contact form in contactForm.test.jsx.
vi.setConfig({ testTimeout: 15000 });

async function open({ phone, standalone = false } = {}) {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.stubEnv('VITE_CONTACT_PHONE', phone ?? ''); // never the developer's real .env number
  window.matchMedia = vi.fn(() => ({ matches: standalone, addEventListener: () => {}, removeEventListener: () => {} }));
  window.scrollTo = vi.fn();
  window.history.pushState({}, '', '/');
  const { router } = await import('../src/app/routes.jsx');
  const { useAuthStore: store } = await import('../src/stores/authStore.js');
  store.setState({ user: null, status: 'anonymous' });
  return { router, store };
}
// The public pages show the running offer (a query), so they need a query client; no retries, so a failing request settles at once.
const view = (router) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
};

afterEach(() => {
  vi.unstubAllEnvs();
  useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null });
});

describe('the public home', () => {
  test('a signed-out visitor reads what the product is, how an order travels, who gets what, a few features and the price', async () => {
    const { router } = await open();
    view(router);
    expect(await screen.findByRole('heading', { level: 1, name: /ওয়েটারের যাচাই/ })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    for (const name of ['একটা অর্ডারের পুরো সফর', 'প্রত্যেকের নিজের স্ক্রিন, নিজের কাজ', 'রেস্টুরেন্টের ভেতরের কথা ভেবে বানানো', 'দাম', /আপনার রেস্টুরেন্টে RestoQR চালু করতে চান/]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    // The four steps, one line each (not the long walk-through: that is on /how-it-works).
    const steps = screen.getByRole('heading', { level: 2, name: 'একটা অর্ডারের পুরো সফর' }).closest('section');
    expect(within(steps).getAllByRole('heading', { level: 3 })).toHaveLength(4);
    expect(screen.queryByRole('button', { name: /গ্রাহক স্ক্যান করেন/ })).toBeNull();
    // Three feature highlights, five roles, one price line.
    const features = screen.getByRole('heading', { level: 2, name: 'রেস্টুরেন্টের ভেতরের কথা ভেবে বানানো' }).closest('section');
    expect(within(features).getAllByRole('heading', { level: 3 })).toHaveLength(3);
    const roles = screen.getByRole('heading', { level: 2, name: 'প্রত্যেকের নিজের স্ক্রিন, নিজের কাজ' }).closest('section');
    expect(within(roles).getAllByRole('heading', { level: 3 })).toHaveLength(5);
    expect(screen.getAllByText('৳1,999')).toHaveLength(1);
    expect(screen.getByText(/RestoQR আপনার টাকা ধরে না/)).toBeInTheDocument(); // the honest line (in the footer)
    await waitFor(() => expect(document.title).toMatch(/QR অর্ডারিং/)); // set in an effect, so under load it lands a tick later
  });

  test('every block leads to its full page', async () => {
    const { router } = await open();
    view(router);
    await screen.findByRole('heading', { level: 1 });
    const main = screen.getByRole('main');
    const hrefs = within(main).getAllByRole('link').map((a) => a.getAttribute('href'));
    for (const to of ['/how-it-works', '/features', '/pricing', '/contact', '/register', '/login']) expect(hrefs).toContain(to);
  });

  test('login is one tap away from the top and from the bottom', async () => {
    const { router } = await open();
    view(router);
    await screen.findByRole('heading', { level: 1 });
    const links = screen.getAllByRole('link', { name: /লগইন/ });
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const l of links) expect(l).toHaveAttribute('href', '/login');
  });

  test('the hero cards are decorative: hidden from screen readers, described in text, no static inline styles, with real dish photos', async () => {
    const { router } = await open();
    const { container } = view(router);
    await screen.findByRole('heading', { level: 1 });
    const hero = screen.getByRole('heading', { level: 1 }).closest('section');
    const cards = hero.querySelectorAll('[aria-hidden="true"] [data-ui]');
    expect(cards).toHaveLength(3); // the guest's menu, the kitchen ticket, the cashier's bill
    expect(hero.querySelectorAll('[data-ui]')).toHaveLength(3); // and no screen of the hero is outside the hidden stage
    const photos = [...container.querySelectorAll('img[src^="/brand/dishes/"]')];
    expect(photos.length).toBeGreaterThanOrEqual(4);
    for (const img of photos) {
      expect(img).toHaveAttribute('alt', ''); // decorative
      expect(img).toHaveAttribute('width');
      expect(img).toHaveAttribute('height'); // no layout shift
    }
    // The production CSP forbids style attributes in markup. Framer Motion sets transforms from script (allowed), so only its elements may carry one.
    expect(container.querySelectorAll('[style]:not([data-motion])')).toHaveLength(0);
    expect(container.querySelector('.s3-stage, .s3-world')).toBeNull(); // no 3D scene any more
    expect(screen.getByText(/তিনটি স্ক্রিন/)).toHaveClass('sr-only');
    expect(screen.queryByText(/ছবিগুলো নমুনা/)).toBeNull(); // the sample-photo credit is no longer in the footer (D73)
  });

  test('there is no phone or WhatsApp button until a contact number is configured', async () => {
    const { router } = await open();
    view(router);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('link', { name: /ফোন করুন/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
    expect(screen.getByText(/অ্যাকাউন্ট খুলতে RestoQR টিমের সঙ্গে কথা বলুন/)).toBeInTheDocument();
  });

  test('with a contact number the call and WhatsApp buttons appear, pointing at it', async () => {
    const { router } = await open({ phone: '+880 1700-000000' });
    view(router);
    await screen.findByRole('heading', { level: 1 });
    // The buttons sit in the closing call to action and in the footer, so there are several; every one points at the configured number.
    const calls = screen.getAllByRole('link', { name: /ফোন করুন/ });
    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const a of calls) expect(a).toHaveAttribute('href', 'tel:+8801700000000');
    const chats = screen.getAllByRole('link', { name: /WhatsApp/ });
    expect(chats.length).toBeGreaterThanOrEqual(2);
    for (const wa of chats) {
      expect(wa).toHaveAttribute('href', 'https://wa.me/8801700000000');
      expect(wa).toHaveAttribute('rel', expect.stringContaining('noopener'));
    }
    expect(within(screen.getByRole('main')).getAllByRole('link', { name: /ফোন করুন/ })).not.toHaveLength(0);
    expect(within(screen.getByRole('contentinfo')).getAllByRole('link', { name: /ফোন করুন/ })).not.toHaveLength(0);
    expect(screen.queryByText(/অ্যাকাউন্ট খুলতে RestoQR টিমের সঙ্গে কথা বলুন/)).toBeNull(); // the no-number sentence is gone
  });

  test('a malformed number is ignored rather than rendered as a broken link', async () => {
    const { router } = await open({ phone: 'call me' });
    view(router);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('link', { name: /ফোন করুন/ })).toBeNull();
  });
});

describe('who does not see it', () => {
  test.each([
    ['owner', '/admin'],
    ['waiter', '/staff/waiter'],
    ['kitchen', '/staff/kitchen'],
    ['cashier', '/staff/cashier'],
    ['superadmin', '/super'],
  ])('a signed-in %s opening "/" goes to %s', async (role, home) => {
    const { router, store } = await open();
    store.setState({ user: { id: 'u1', role, name: 'X' }, accessToken: 't', status: 'authenticated', limited: null });
    view(router);
    await waitFor(() => expect(router.state.location.pathname).toBe(home));
    expect(screen.queryByRole('heading', { level: 1, name: /ওয়েটারের যাচাই/ })).toBeNull();
  });

  test('an installed staff app (standalone) opens on the login screen, not the brochure', async () => {
    const { router } = await open({ standalone: true });
    view(router);
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  test('while the session is being restored nothing flashes: no page and no redirect yet', async () => {
    const { router, store } = await open();
    store.setState({ user: null, status: 'loading' });
    view(router);
    expect(router.state.location.pathname).toBe('/');
    expect(screen.queryByRole('heading', { level: 1, name: /ওয়েটারের যাচাই/ })).toBeNull();
    store.setState({ status: 'anonymous' });
    expect(await screen.findByRole('heading', { level: 1, name: /ওয়েটারের যাচাই/ })).toBeInTheDocument();
  });
});
