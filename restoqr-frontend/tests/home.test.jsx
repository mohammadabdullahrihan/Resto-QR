import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RouterProvider } from 'react-router-dom';
import { useAuthStore } from '../src/stores/authStore.js';

// US-H1..H3 (docs/02 §4.0): the public page at "/". What a visitor can read, how they reach login, who never sees it.
vi.setConfig({ testTimeout: 15000 });

async function open({ phone, standalone = false } = {}) {
  vi.resetModules();
  vi.unstubAllEnvs();
  vi.stubEnv('VITE_CONTACT_PHONE', phone ?? ''); // never the developer's real .env number
  window.matchMedia = vi.fn(() => ({ matches: standalone, addEventListener: () => {}, removeEventListener: () => {} }));
  window.history.pushState({}, '', '/');
  const { router } = await import('../src/app/routes.jsx');
  const { useAuthStore: store } = await import('../src/stores/authStore.js');
  return { router, store };
}
const view = (router) => render(<RouterProvider router={router} />);

afterEach(() => {
  vi.unstubAllEnvs();
  useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null });
});

describe('the public home', () => {
  test('a signed-out visitor reads what the product is, how an order travels, who gets what, and what it does not do', async () => {
    const { router, store } = await open();
    store.setState({ user: null, status: 'anonymous' });
    view(router);
    expect(await screen.findByRole('heading', { level: 1, name: /ওয়েটারের যাচাই/ })).toBeInTheDocument();
    for (const name of [/একটা অর্ডার কীভাবে চলে/, /প্রত্যেকে নিজের কাজের স্ক্রিন পান/, /রেস্টুরেন্টের জন্য যা ভেবে বানানো/, /সোজা কথা/]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('heading', { level: 3, name: /গ্রাহক স্ক্যান করেন|ওয়েটার যাচাই করেন|কিচেন রান্না করে|ক্যাশিয়ার বিল নেন/ })).toHaveLength(4);
    expect(screen.getByText(/RestoQR আপনার টাকা ধরে না/)).toBeInTheDocument(); // the honest line
    expect(screen.getByRole('heading', { name: 'দাম' })).toBeInTheDocument(); // the price section
    expect(screen.getByText('৳999')).toBeInTheDocument();
    expect(document.title).toMatch(/QR অর্ডারিং/);
  });

  test('login is one tap away from the top and from the bottom', async () => {
    const { router, store } = await open();
    store.setState({ user: null, status: 'anonymous' });
    view(router);
    await screen.findByRole('heading', { level: 1 });
    const links = screen.getAllByRole('link', { name: /লগইন/ });
    expect(links.length).toBeGreaterThanOrEqual(3);
    for (const l of links) expect(l).toHaveAttribute('href', '/login');
  });

  test('the hero cards are decorative: hidden from screen readers, described in text, no static inline styles, with the samples caption and real dish photos', async () => {
    const { router, store } = await open();
    store.setState({ user: null, status: 'anonymous' });
    const { container } = view(router);
    await screen.findByRole('heading', { level: 1 });
    const cards = container.querySelectorAll('[aria-hidden="true"] [data-ui][data-motion]');
    expect(cards).toHaveLength(3); // the guest's menu, the kitchen ticket, the cashier's bill
    expect(cards[0].closest('[aria-hidden="true"]')).toBeTruthy();
    const photos = [...container.querySelectorAll('img[src^="/brand/dishes/"]')];
    expect(photos.length).toBeGreaterThanOrEqual(4);
    for (const img of photos) expect(img).toHaveAttribute('alt', ''); // decorative
    // The production CSP forbids style attributes in markup. Framer Motion sets transforms from script (allowed), so only its elements may carry one.
    expect(container.querySelectorAll('[style]:not([data-motion])')).toHaveLength(0);
    expect(container.querySelector('.s3-stage, .s3-world')).toBeNull(); // no 3D scene any more
    expect(screen.getByText(/তিনটি স্ক্রিন/)).toHaveClass('sr-only');
    expect(screen.getByText(/ছবিগুলো উদাহরণ/)).toBeInTheDocument(); // the honesty caption
  });

  test('the walk-through lists the four stages as real buttons; picking one opens it and moves the ticket', async () => {
    const { router, store } = await open();
    store.setState({ user: null, status: 'anonymous' });
    const { container } = view(router);
    await screen.findByRole('heading', { level: 1 });
    const stages = screen.getAllByRole('button', { name: /গ্রাহক স্ক্যান করেন|ওয়েটার যাচাই করেন|কিচেন রান্না করে|ক্যাশিয়ার বিল নেন/ });
    expect(stages).toHaveLength(4);
    expect(stages.map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false', 'false']);
    const ticket = () => container.querySelector('#how [data-ui]');
    expect(within(ticket()).getAllByText('যাচাইয়ের অপেক্ষায়').length).toBeGreaterThan(0);
    fireEvent.click(stages[3]);
    expect(stages.map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false', 'true']);
    expect(within(ticket()).getAllByText('পরিশোধিত').length).toBeGreaterThan(0);
    expect(screen.getByText('৳792', { selector: '#how span' })).toBeInTheDocument();
  });

  test('the FAQ is running text in two columns (no accordion), each question the medium-weight opening of its paragraph; the honest limits are on the page', async () => {
    const { router, store } = await open();
    store.setState({ user: null, status: 'anonymous' });
    const { container } = view(router);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByRole('heading', { level: 2, name: 'সাধারণ প্রশ্ন' })).toBeInTheDocument();
    expect(container.querySelectorAll('details')).toHaveLength(0);
    const faq = container.querySelector('#faq');
    const paragraphs = faq.querySelectorAll('p.break-inside-avoid');
    expect(paragraphs).toHaveLength(6);
    for (const p of paragraphs) expect(p.querySelector(':scope > span.font-medium')).toBeTruthy();
    expect(screen.getByText(/ইন্টারনেট \(ক্লাউড\) দিয়ে আসে/)).toBeInTheDocument();
    expect(screen.getByText(/অনলাইন পেমেন্ট গেটওয়ে এখনও নেই/)).toBeInTheDocument();
    expect(screen.getByText('৳999')).toBeInTheDocument(); // still exactly one price line
  });

  test('there is no contact button until a contact number is configured', async () => {
    const { router, store } = await open();
    store.setState({ user: null, status: 'anonymous' });
    view(router);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('link', { name: /ফোন করুন/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
    expect(screen.getByText(/অ্যাকাউন্ট খুলতে RestoQR টিমের সঙ্গে কথা বলুন/)).toBeInTheDocument();
  });

  test('with a contact number the call and WhatsApp buttons appear, pointing at it', async () => {
    const { router, store } = await open({ phone: '+880 1700-000000' });
    store.setState({ user: null, status: 'anonymous' });
    view(router);
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByRole('link', { name: /ফোন করুন/ })).toHaveAttribute('href', 'tel:+8801700000000');
    const wa = screen.getByRole('link', { name: /WhatsApp/ });
    expect(wa).toHaveAttribute('href', 'https://wa.me/8801700000000');
    expect(wa).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  test('a malformed number is ignored rather than rendered as a broken link', async () => {
    const { router, store } = await open({ phone: 'call me' });
    store.setState({ user: null, status: 'anonymous' });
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
    const { router, store } = await open({ standalone: true });
    store.setState({ user: null, status: 'anonymous' });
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

describe('language', () => {
  test('the page is fully available in English too', async () => {
    const { router, store } = await open();
    const { setLanguage } = await import('../src/i18n/index.js');
    await setLanguage('en');
    store.setState({ user: null, status: 'anonymous' });
    view(router);
    expect(await screen.findByRole('heading', { level: 1, name: /waiter checks it/ })).toBeInTheDocument();
    const how = screen.getByRole('heading', { level: 2, name: /How one order travels/ });
    expect(within(how.closest('section')).getAllByRole('heading', { level: 3 })).toHaveLength(4);
    await setLanguage('bn');
  });
});
