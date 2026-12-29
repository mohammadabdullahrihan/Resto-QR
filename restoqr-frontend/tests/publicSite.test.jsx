import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import i18n from 'i18next';

// US-H4 (docs/02 §4.0): the public site is six pages in one layout. Each has its own address, h1, title and description; the header and
// footer are the same everywhere; a signed-in user never sees any of them; no translation key is ever printed.
vi.setConfig({ testTimeout: 30000 });

const PAGES = [
  { path: '/', bn: /ওয়েটারের যাচাই/, en: /waiter checks it/, title: /QR অর্ডারিং/, titleEn: /QR ordering/ },
  { path: '/features', bn: 'রেস্টুরেন্টের ভেতরের কথা ভেবে বানানো', en: 'Built around how a restaurant really works', title: /^ফিচার/, titleEn: /^Features/ },
  { path: '/how-it-works', bn: 'একটা অর্ডারের পুরো সফর', en: 'The whole journey of one order', title: /^কীভাবে কাজ করে/, titleEn: /^How it works/ },
  { path: '/pricing', bn: 'একটাই দাম, লুকানো খরচ নেই', en: 'One price, no hidden costs', title: /^দাম/, titleEn: /^Pricing/ },
  { path: '/about', bn: 'RestoQR কী, আর কী নয়', en: 'What RestoQR is, and what it is not', title: /^আমাদের সম্পর্কে/, titleEn: /^About/ },
  { path: '/contact', bn: 'RestoQR টিমের সঙ্গে কথা বলুন', en: 'Talk to the RestoQR team', title: /^যোগাযোগ/, titleEn: /^Contact/ },
];

const LABEL = { '/': 'হোম', '/features': 'ফিচার', '/how-it-works': 'কীভাবে কাজ করে', '/pricing': 'দাম', '/about': 'আমাদের সম্পর্কে', '/contact': 'যোগাযোগ' };

async function open(path = '/', { phone = '', standalone = false, lng = 'bn' } = {}) {
  vi.resetModules();
  localStorage.setItem('lang', lng); // read when the (fresh) i18n module starts
  vi.unstubAllEnvs();
  vi.stubEnv('VITE_CONTACT_PHONE', phone);
  window.matchMedia = vi.fn(() => ({ matches: standalone, addEventListener: () => {}, removeEventListener: () => {} }));
  window.scrollTo = vi.fn();
  window.history.pushState({}, '', path);
  await (await import('../src/i18n/index.js')).i18nReady; // the app waits for the shared strings before it renders (main.jsx)
  const { router } = await import('../src/app/routes.jsx');
  const { useAuthStore } = await import('../src/stores/authStore.js');
  useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null });
  return { router, store: useAuthStore };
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
const go = (router, path) => act(async () => router.navigate(path));
const h1 = () => screen.findByRole('heading', { level: 1 });

afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.removeItem('lang');
});

describe('each page', () => {
  test.each(PAGES)('$path has one h1, its own title and description, the header and the footer', async ({ path, bn, title }) => {
    const { router } = await open(path);
    const { container } = view(router);
    expect(await screen.findByRole('heading', { level: 1, name: bn }, { timeout: 8000 })).toBeInTheDocument(); // a lazy page can be slow to arrive under load
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(document.title).toMatch(title);
    expect(document.title.length).toBeLessThanOrEqual(60);
    const desc = document.head.querySelector('meta[name="description"]').getAttribute('content');
    expect(desc.length).toBeGreaterThan(60);
    expect(desc.length).toBeLessThanOrEqual(200);
    // Header: Home and the five pages, theme, language, Sign up, Login. Footer: the talk-to-us button, the same six pages, open-a-restaurant and Login, then the bottom row: the four legal pages and back to top.
    const nav = screen.getByRole('navigation', { name: 'মূল মেনু' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/', '/features', '/how-it-works', '/pricing', '/about', '/contact']);
    expect(screen.getByRole('banner')).toContainElement(screen.getAllByRole('link', { name: 'লগইন' })[0]);
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'সাইন আপ' })).toHaveAttribute('href', '/register'); // owners can open a restaurant themselves
    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/contact', '/', '/features', '/how-it-works', '/pricing', '/about', '/contact', '/register', '/login', '/privacy', '/terms', '/guest-privacy', '/guest-terms', '#main']);
    expect(within(footer).getByRole('link', { name: 'নতুন রেস্টুরেন্ট খুলুন' })).toHaveAttribute('href', '/register');
    expect(screen.getByRole('link', { name: /মূল অংশে যান/ })).toHaveAttribute('href', '#main'); // the skip link
    // Headings never skip a level (h1 -> h2 -> h3).
    const levels = [...container.querySelectorAll('h1, h2, h3, h4')].map((h) => +h.tagName[1]);
    levels.forEach((lv, i) => expect(lv - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1));
    // The production CSP forbids style attributes: only Framer Motion's own elements may carry one.
    expect(container.querySelectorAll('[style]:not([data-motion])')).toHaveLength(0);
    for (const img of container.querySelectorAll('img')) {
      expect(img).toHaveAttribute('width');
      expect(img).toHaveAttribute('height');
    }
  });

  test('the title and description go away with the page', async () => {
    document.title = 'RestoQR';
    const { router } = await open('/pricing');
    const { unmount } = view(router);
    await h1();
    expect(document.title).toMatch(/^দাম/);
    unmount();
    expect(document.title).not.toMatch(/^দাম/);
  });

  test('an unknown public path is the not-found page, not a blank site', async () => {
    const { router } = await open('/nope');
    view(router);
    expect(await h1()).toHaveTextContent(/পাওয়া যায়নি/);
  });
});

describe('navigation', () => {
  test('the header links open their pages without a reload and the current one is marked', async () => {
    const { router } = await open('/');
    view(router);
    await h1();
    const nav = screen.getByRole('navigation', { name: 'মূল মেনু' });
    const links = within(nav).getAllByRole('link').map((l) => l.textContent);
    expect(links[0]).toBe('হোম'); // Home is the first link of the header
    expect(within(nav).getByRole('link', { current: 'page' })).toHaveAttribute('href', '/'); // and it is the current one on the home page, only
    for (const { path, bn } of PAGES.slice(1)) {
      // A page that is loaded on demand suspends while it arrives; the click has to be awaited so React can finish that render.
      await act(async () => {
        fireEvent.click(within(nav).getByRole('link', { name: LABEL[path] }));
      });
      await waitFor(() => expect(router.state.location.pathname).toBe(path));
      expect(await screen.findByRole('heading', { level: 1, name: bn })).toBeInTheDocument();
      expect(within(nav).getByRole('link', { current: 'page' })).toHaveAttribute('href', path);
      expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
      expect(screen.getByRole('main')).toHaveFocus(); // keyboard users land on the new page
    }
    fireEvent.click(within(nav).getByRole('link', { name: 'হোম' })); // and Home brings you back; it is not marked on the other pages
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(within(nav).getByRole('link', { current: 'page' })).toHaveAttribute('href', '/');
  });

  test('the brand goes home and the page links in the footer work', async () => {
    const { router } = await open('/about');
    view(router);
    await h1();
    fireEvent.click(screen.getAllByRole('link', { name: 'RestoQR, হোম পেজ' })[0]);
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    fireEvent.click(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'দাম' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/pricing'));
  });

  test('on a phone the page links sit in a menu button: it opens, closes with Esc (focus returns), and following a link closes it; Login stays visible', async () => {
    const { router } = await open('/');
    view(router);
    await h1();
    const toggle = screen.getByRole('button', { name: 'মেনু খুলুন' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', 'site-menu');
    expect(document.getElementById('site-menu')).toBeNull();
    fireEvent.click(toggle);
    const close = screen.getByRole('button', { name: 'মেনু বন্ধ করুন' });
    expect(close).toHaveAttribute('aria-expanded', 'true');
    const menu = document.getElementById('site-menu');
    expect(within(menu).getAllByRole('link')).toHaveLength(7); // Home, the five pages, and Sign up (the header has no room for it on a phone)
    expect(screen.getByRole('banner')).toContainElement(screen.getAllByRole('link', { name: 'লগইন' })[0]); // Login is in the bar, not in the menu
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(document.getElementById('site-menu')).toBeNull()); // it leaves with a short fade, not at once
    expect(screen.getByRole('button', { name: 'মেনু খুলুন' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'মেনু খুলুন' }));
    fireEvent.click(within(document.getElementById('site-menu')).getByRole('link', { name: 'দাম' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/pricing'));
    await waitFor(() => expect(document.getElementById('site-menu')).toBeNull());
  });
});

describe('what each page says', () => {
  test('/features: the opening module and the seven others, each beside a decorative fragment', async () => {
    const { router } = await open('/features');
    const { container } = view(router);
    await h1();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(8 + 1); // verify + seven rows + the closing call to action
    expect(screen.getByRole('heading', { level: 2, name: 'ওয়েটারের যাচাই বাধ্যতামূলক' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'রিফান্ডে ম্যানেজারের PIN' })).toBeInTheDocument();
    expect(container.querySelectorAll('[aria-hidden="true"] [data-ui]').length).toBeGreaterThanOrEqual(7);
  });

  test('/how-it-works: the four stages are buttons that move the ticket, then the five roles', async () => {
    const { router } = await open('/how-it-works');
    const { container } = view(router);
    await h1();
    const stages = screen.getAllByRole('button', { name: /গ্রাহক স্ক্যান করেন|ওয়েটার যাচাই করেন|কিচেন রান্না করে|ক্যাশিয়ার বিল নেন/ });
    expect(stages).toHaveLength(4);
    expect(stages.map((b) => b.getAttribute('aria-expanded'))).toEqual(['true', 'false', 'false', 'false']);
    const ticket = () => container.querySelector('#how [data-ui]');
    expect(within(ticket()).getAllByText('যাচাইয়ের অপেক্ষায়').length).toBeGreaterThan(0);
    fireEvent.click(stages[3]);
    expect(stages.map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false', 'true']);
    expect(within(ticket()).getAllByText('পরিশোধিত').length).toBeGreaterThan(0);
    expect(screen.getByText('৳792', { selector: '#how span' })).toBeInTheDocument();
    const roles = screen.getByRole('heading', { level: 2, name: 'প্রত্যেকের নিজের স্ক্রিন, নিজের কাজ' }).closest('section');
    expect(within(roles).getAllByRole('heading', { level: 3 })).toHaveLength(5);
  });

  test('/pricing: exactly one price and one plan, what is and is not included, the FAQ always open (no accordion)', async () => {
    const { router } = await open('/pricing');
    const { container } = view(router);
    await h1();
    expect(screen.getAllByText('৳1,999').length).toBeGreaterThan(0); // the plan card (the package list repeats the base price)
    expect(screen.getByText('প্রথম ৩০ দিন বিনামূল্যে')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'এর মধ্যে যা পাচ্ছেন' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'যা আমরা করি না' })).toBeInTheDocument();
    expect(screen.getAllByText(/আপনার টাকা ধরি না/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/এন্টারপ্রাইজ|বেসিক|স্ট্যান্ডার্ড/)).toBeNull(); // no plan table (NG-17)
    expect(container.querySelectorAll('details')).toHaveLength(0);
    // Thirteen questions, each an h3 with its answer right under it, all in the page (nothing hidden behind a click).
    const faq = container.querySelector('#faq');
    const questions = within(faq).getAllByRole('heading', { level: 3 });
    expect(questions).toHaveLength(14);
    for (const q of questions) expect(q.nextElementSibling?.tagName).toBe('P');
    expect(within(faq).getByText(/^কমিশন নেই। গ্রাহক সরাসরি আপনাকেই টাকা দেন/)).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'সাধারণ প্রশ্ন' })).toBeInTheDocument();
  });

  test('/about: what it is and is not, who it is for, the honest limits; no testimonials, logos or invented numbers', async () => {
    const { router } = await open('/about');
    const { container } = view(router);
    await h1();
    for (const name of ['RestoQR কী', 'RestoQR যা নয়', 'কাদের জন্য', 'সোজা কথা']) expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    expect(screen.getByText(/ইন্টারনেট \(ক্লাউড\) দিয়ে আসে/)).toBeInTheDocument();
    expect(screen.getByText(/অনলাইন পেমেন্ট গেটওয়ে এখনও নেই/)).toBeInTheDocument();
    expect(screen.getByText(/রেস্টুরেন্টের মালিক Google দিয়ে নিজেই সাইন আপ করে অ্যাকাউন্ট খুলতে পারেন/)).toBeInTheDocument(); // owners can sign up at /register
    expect(screen.queryByText(/সাইন-আপ এখনও নেই/)).toBeNull(); // the old limitation is gone
    expect(container.querySelector('blockquote')).toBeNull();
    expect(screen.queryByText(/১০০|হাজার|\d{2,}\+|★/)).toBeNull();
  });

  test('/contact: no phone or WhatsApp button until a number is configured, then both appear', async () => {
    let { router } = await open('/contact');
    const first = view(router);
    await h1();
    expect(screen.queryByRole('link', { name: /ফোন করুন/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
    expect(screen.getByText(/ফোন নম্বর এখনও দেওয়া নেই/)).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'আমাদের লিখুন' })).toBeInTheDocument(); // the form is there either way
    expect(screen.getByRole('link', { name: 'লগইন করুন' })).toHaveAttribute('href', '/login');
    first.unmount();

    ({ router } = await open('/contact', { phone: '+880 1700-000000' }));
    view(router);
    await h1();
    // The closing call to action and the footer both carry the buttons, so there are several; every one points at the configured number.
    const calls = screen.getAllByRole('link', { name: /ফোন করুন/ });
    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const a of calls) expect(a).toHaveAttribute('href', 'tel:+8801700000000');
    const chats = screen.getAllByRole('link', { name: /WhatsApp/ });
    expect(chats.length).toBeGreaterThanOrEqual(2);
    for (const a of chats) expect(a).toHaveAttribute('href', 'https://wa.me/8801700000000');
    expect(screen.queryByText(/ফোন নম্বর এখনও দেওয়া নেই/)).toBeNull();
  });
});

describe('who does not see the public site', () => {
  test.each(PAGES.map((p) => p.path))('a signed-in owner opening %s goes to the admin home', async (path) => {
    const { router, store } = await open(path);
    store.setState({ user: { id: 'u1', role: 'owner', name: 'X' }, accessToken: 't', status: 'authenticated', limited: null });
    view(router);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
    expect(screen.queryByRole('navigation', { name: 'মূল মেনু' })).toBeNull();
  });

  test.each(PAGES.map((p) => p.path))('an installed app (standalone) opening %s goes to the login screen', async (path) => {
    const { router } = await open(path, { standalone: true });
    view(router);
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  test.each(PAGES.map((p) => p.path))('while the session is restored %s shows nothing of the site and does not redirect', async (path) => {
    const { router, store } = await open(path);
    store.setState({ user: null, status: 'loading' });
    view(router);
    expect(router.state.location.pathname).toBe(path);
    expect(screen.queryByRole('banner')).toBeNull();
    store.setState({ status: 'anonymous' });
    expect(await h1()).toBeInTheDocument();
  });
});

describe('language and raw keys', () => {
  // A translation key printed on screen ("marketing.nav.roles") is a bug the visitor sees. Every page, both languages: no text that looks
  // like a dotted key, and i18next never reports a missing key while the page renders.
  const KEY = /\b(marketing|common|app|auth|shell|errors|offline|roles|theme|pages)\.[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*\b/;
  // The text of every text node, one space apart (so "...an app." and a button "Add" next to it are not read as "app.Add").
  const textOf = (root) => {
    const out = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) out.push(walker.currentNode.nodeValue);
    return out.join(' ');
  };

  test.each([['bn'], ['en']])('every page in %s prints no translation key and has no missing key', async (lng) => {
    const { router } = await open('/', { lng });
    const missing = [];
    const before = { saveMissing: i18n.options.saveMissing, missingKeyHandler: i18n.options.missingKeyHandler };
    i18n.options.saveMissing = true;
    i18n.options.missingKeyHandler = (_lngs, _ns, key) => missing.push(key);
    const { container } = view(router);
    await h1();
    try {
      for (const page of PAGES) {
        await go(router, page.path);
        expect(await screen.findByRole('heading', { level: 1, name: page[lng] })).toBeInTheDocument();
        const text = textOf(container) + ' ' + document.title + ' ' + document.head.querySelector('meta[name="description"]').getAttribute('content');
        expect(text.match(KEY)?.[0], `${page.path} (${lng}) prints a key`).toBeUndefined();
        for (const el of container.querySelectorAll('[aria-label], [alt], [title]')) {
          for (const a of ['aria-label', 'alt', 'title']) expect(el.getAttribute(a) ?? '', `${page.path} (${lng}) ${a}`).not.toMatch(KEY);
        }
        expect(document.title).toMatch(lng === 'bn' ? page.title : page.titleEn);
      }
      expect(missing).toEqual([]);
    } finally {
      Object.assign(i18n.options, before);
    }
  });

  test('switching the language on a page keeps the page and flips its title, menu and footer', async () => {
    const { router } = await open('/pricing');
    view(router);
    await h1();
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'English' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'One price, no hidden costs' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/pricing');
    expect(document.title).toMatch(/^Pricing/);
    expect(screen.getByRole('navigation', { name: 'Main menu' })).toBeInTheDocument();
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'About' })).toBeInTheDocument();
  });

  test('the home is fully available in English too', async () => {
    const { router } = await open('/', { lng: 'en' });
    view(router);
    expect(await screen.findByRole('heading', { level: 1, name: /waiter checks it/ })).toBeInTheDocument();
    const how = screen.getByRole('heading', { level: 2, name: /The whole journey of one order/ });
    expect(within(how.closest('section')).getAllByRole('heading', { level: 3 })).toHaveLength(4);
  });
});

describe('real photographs on every page', () => {
  // The owner's brief: the public pages are not "just text". Counts are floors, not exact numbers, so a layout tweak does not break them.
  const FLOORS = { '/': 20, '/features': 25, '/how-it-works': 15, '/pricing': 10, '/about': 10, '/contact': 4 };

  test.each(Object.entries(FLOORS))('%s has at least %i dish photos, all decorative, sized, and only the ones above the fold are eager', async (path, floor) => {
    const { router } = await open(path);
    const { container } = view(router);
    await h1();
    const photos = [...container.querySelectorAll('main img[src^="/brand/dishes/"]')];
    expect(photos.length).toBeGreaterThanOrEqual(floor);
    for (const img of photos) {
      expect(img).toHaveAttribute('alt', '');
      expect(img).toHaveAttribute('width');
      expect(img).toHaveAttribute('height');
    }
    expect(photos.filter((img) => img.getAttribute('loading') === 'lazy').length).toBeGreaterThan(photos.length / 2);
  });

  test('the footer no longer carries the sample-photo credit (D73)', async () => {
    const { router } = await open('/about');
    view(router);
    await h1();
    expect(within(screen.getByRole('contentinfo')).queryByText(/CC0/)).toBeNull();
  });
});
