import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../src/i18n/index.js';
import { MotionRoot } from '../src/components/motion/index.js';
import AdminLayout from '../src/features/admin/AdminLayout.jsx';
import FirstRunCard from '../src/features/admin/guide/FirstRunCard.jsx';
import GuidePage from '../src/features/admin/guide/GuidePage.jsx';
import { REGULAR_FALLBACK_PAISA } from '../src/features/admin/guide/guidePrices.js';
import { guideKey } from '../src/features/admin/guide/guideState.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { formatTaka } from '../src/lib/money.js';
import { GROUP_DISCOUNT_TIERS } from '../src/lib/pricing.js';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });

const t = i18n.t.bind(i18n);
const OWNER = { id: 'u-owner', role: 'owner', restaurantId: 'r1', name: 'Rahim Uddin' };
const KEY = guideKey(OWNER.id, OWNER.restaurantId);
const RESTAURANT = { restaurant: { id: 'r1', name: 'পদ্মাপাড় রেস্টুরেন্ট', logo: null } };
const OFFER = { offer: { id: 'o1', regularPaisa: 199_900, offerPaisa: 149_900, endsAt: '2099-01-01T00:00:00.000Z' }, serverNow: new Date().toISOString() };
const NO_OFFER = { offer: null, serverNow: new Date().toISOString() };

const item = (over = {}) => ({ id: 'i1', name: 'ভাত', isActive: true, isAvailable: true, ...over });
const table = (over = {}) => ({ id: 't1', label: '1', isActive: true, ...over });
const person = (over = {}) => ({ id: 'p1', name: 'Waiter', role: 'waiter', isActive: true, ...over });

/** The four lists the checklist reads, plus the restaurant and the offer. `data` overrides each. */
function api({ items = [], tables = [], users = [], orders = [], offer = NO_OFFER, ...more } = {}) {
  return mockApi({
    'GET /menu/items': { items },
    'GET /tables': { items: tables },
    'GET /users': { items: users, nextCursor: null },
    'GET /orders': { items: orders, nextCursor: null },
    'GET /restaurant': RESTAURANT,
    'GET /outlets': { outlets: [] },
    'GET /public/offer': offer,
    ...more,
  });
}

const step = (id) => screen.getByText(t(`guide.steps.${id}.title`)).closest('li');

beforeEach(() => {
  localStorage.clear();
  document.title = 'RestoQR';
});

describe('First-run checklist (A12)', () => {
  test('a fresh account shows 0 of 5, the menu step as next, and the QR step as a manual tick', async () => {
    api();
    renderScreen(<FirstRunCard />, { user: OWNER });
    expect(await screen.findByText(t('guide.firstRun.progress', { done: 0, total: 5 }))).toBeInTheDocument();
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '5');
    // Each step has its page's button.
    expect(within(step('menu')).getByRole('link', { name: t('guide.steps.menu.action') })).toHaveAttribute('href', '/admin/menu');
    expect(within(step('tables')).getByRole('link')).toHaveAttribute('href', '/admin/tables');
    expect(within(step('qr')).getByRole('link')).toHaveAttribute('href', '/admin/tables/print');
    expect(within(step('staff')).getByRole('link')).toHaveAttribute('href', '/admin/staff');
    expect(within(step('order')).getByRole('link')).toHaveAttribute('href', '/staff/waiter/new');
    // Only the QR step is ticked by hand.
    expect(within(step('qr')).getByRole('button', { name: t('guide.firstRun.qrTick') })).toHaveAttribute('aria-pressed', 'false');
    expect(within(step('menu')).queryByRole('button', { name: t('guide.firstRun.qrTick') })).not.toBeInTheDocument();
  });

  test('menu, tables, staff and the first order tick themselves from the data the app already loads', async () => {
    api({ items: [item()], tables: [table()], users: [{ ...person(), role: 'owner' }, person()], orders: [{ id: 'o1', status: 'paid' }] });
    renderScreen(<FirstRunCard />, { user: OWNER });
    // Four of five: the QR sheet is the only one left.
    expect(await screen.findByText(t('guide.firstRun.progress', { done: 4, total: 5 }))).toBeInTheDocument();
    for (const id of ['menu', 'tables', 'staff', 'order']) expect(step(id)).toHaveTextContent(t('guide.firstRun.done'));
    expect(step('qr')).toHaveTextContent(t('guide.firstRun.next'));
  });

  test('a hidden or switched-off dish, a closed table and an owner-only staff list do not count', async () => {
    api({
      items: [item({ isAvailable: false }), item({ id: 'i2', isActive: false })],
      tables: [table({ isActive: false })],
      users: [{ ...person(), role: 'owner' }, person({ id: 'p2', isActive: false })],
    });
    renderScreen(<FirstRunCard />, { user: OWNER });
    expect(await screen.findByText(t('guide.firstRun.progress', { done: 0, total: 5 }))).toBeInTheDocument();
  });

  test('ticking the QR sheet is remembered on this device under restoqr.guide.<userId>.<restaurantId>', async () => {
    api({ items: [item()], tables: [table()], users: [person()], orders: [{ id: 'o1' }] });
    renderScreen(<FirstRunCard />, { user: OWNER });
    fireEvent.click(await screen.findByRole('button', { name: t('guide.firstRun.qrTick') }));
    expect(KEY).toBe('restoqr.guide.u-owner.r1');
    expect(JSON.parse(localStorage.getItem(KEY))).toMatchObject({ qrPrinted: true });
    // Five of five: one calm line, no list of steps.
    expect((await screen.findByText(t('guide.firstRun.allDone'))).closest('[role="status"]')).not.toBeNull(); // announced politely
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  test('closing it persists, hides the card and stops the reads; a stored ticks survive', async () => {
    const fetch = api();
    localStorage.setItem(KEY, JSON.stringify({ dismissed: false, qrPrinted: true }));
    renderScreen(<FirstRunCard />, { user: OWNER });
    fireEvent.click(await screen.findByRole('button', { name: t('guide.firstRun.dismiss') }));
    await waitFor(() => expect(screen.queryByRole('progressbar')).not.toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem(KEY))).toEqual({ dismissed: true, qrPrinted: true });
    const reads = fetch.mock.calls.length;
    await act(async () => {});
    expect(fetch.mock.calls.length).toBe(reads);
  });

  test('a card that was closed in an earlier visit never shows, and makes no request', async () => {
    localStorage.setItem(KEY, JSON.stringify({ dismissed: true, qrPrinted: false }));
    const fetch = api();
    renderScreen(<FirstRunCard />, { user: OWNER });
    await act(async () => {});
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  test('it never guesses: when a list cannot be read the card stays hidden', async () => {
    api({ 'GET /users': () => apiError(500, 'INTERNAL') });
    renderScreen(<FirstRunCard />, { user: OWNER });
    await act(async () => {});
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  test('a manager (or anyone but the owner) has no checklist and nothing is fetched', async () => {
    const fetch = api();
    renderScreen(<FirstRunCard />, { user: { ...OWNER, role: 'manager' } });
    await act(async () => {});
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('Next-step bar and the sidebar (A12)', () => {
  function layout(path = '/admin/menu', user = OWNER) {
    useAuthStore.setState({ user, accessToken: 'tok', status: 'authenticated', limited: null });
    const router = createMemoryRouter(
      [
        {
          path: '/admin',
          element: <AdminLayout />,
          children: [
            { index: true, element: <p>home</p> },
            { path: 'menu', element: <p>menu page</p> },
          ],
        },
      ],
      { initialEntries: [path] },
    );
    return render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MotionRoot>
          <RouterProvider router={router} />
        </MotionRoot>
      </QueryClientProvider>,
    );
  }

  test('while the checklist is open every admin page shows the next step; the matching nav entry has the soft ring; Close removes both', async () => {
    api({ items: [item()] }); // the menu step is done: tables is next
    layout('/admin/menu');
    const bar = await screen.findByRole('region', { name: t('guide.bar.label') });
    expect(within(bar).getByText(t('guide.steps.tables.title'))).toBeInTheDocument();
    expect(within(bar).getByRole('link', { name: t('guide.bar.open') })).toHaveAttribute('href', '/admin/tables');
    const nav = screen.getByRole('navigation', { name: t('adminNav.label') });
    const tables = within(nav).getByRole('link', { name: new RegExp(t('adminNav.tables')) });
    expect(tables).toHaveClass('guide-nudge');
    expect(tables).toHaveTextContent(t('adminNav.nextStepHint')); // not colour alone
    expect(within(nav).getByRole('link', { name: new RegExp(t('adminNav.staff')) })).not.toHaveClass('guide-nudge');

    fireEvent.click(within(bar).getByRole('button', { name: t('guide.bar.dismiss') }));
    await waitFor(() => expect(screen.queryByRole('region', { name: t('guide.bar.label') })).not.toBeInTheDocument());
    expect(tables).not.toHaveClass('guide-nudge');
    expect(JSON.parse(localStorage.getItem(KEY))).toMatchObject({ dismissed: true });
  });

  test('the bar is not repeated on the dashboard itself (the card is there)', async () => {
    const fetch = api();
    layout('/admin');
    await waitFor(() => expect(fetch.calls('GET /orders').length).toBeGreaterThan(0));
    await act(async () => {});
    expect(screen.queryByRole('region', { name: t('guide.bar.label') })).not.toBeInTheDocument();
  });

  test('the bar announces politely only when the step changes, not when it first appears', async () => {
    const fetch = api();
    layout('/admin/menu');
    const bar = await screen.findByRole('region', { name: t('guide.bar.label') });
    expect(bar.querySelector('[aria-live="polite"]')).toBeEmptyDOMElement();
    expect(fetch.calls('GET /menu/items')).toHaveLength(1);
  });

  test('a manager has no bar and no ring, but does have the guide in the sidebar', async () => {
    api();
    layout('/admin/menu', { ...OWNER, role: 'manager' });
    const nav = await screen.findByRole('navigation', { name: t('adminNav.label') });
    expect(within(nav).getByRole('link', { name: new RegExp(t('adminNav.guide')) })).toHaveAttribute('href', '/admin/guide');
    await act(async () => {});
    expect(screen.queryByRole('region', { name: t('guide.bar.label') })).not.toBeInTheDocument();
  });
});

describe('Restaurant guide page (A12)', () => {
  const show = (user = OWNER) => renderScreen(<GuidePage />, { user });
  const sectionIds = () => t('guide.sections', { returnObjects: true }).map((s) => s.id);

  test('has one h1, a labelled contents nav, and every topic as a section with its own heading, in the order of A12', async () => {
    api();
    show();
    expect(await screen.findAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('guide.page.title'));
    const nav = screen.getByRole('navigation', { name: t('guide.page.contents') });
    const sections = t('guide.sections', { returnObjects: true });
    expect(sections.length).toBeGreaterThanOrEqual(15);
    const links = within(nav).getAllByRole('link');
    expect(links).toHaveLength(sections.length);
    sections.forEach((s, i) => {
      expect(links[i]).toHaveAttribute('href', `#guide-${s.id}`);
      expect(document.getElementById(`guide-${s.id}`)).toBeInTheDocument();
      expect(within(document.getElementById(`guide-${s.id}`)).getByRole('heading', { level: 2 })).toHaveTextContent(s.title);
    });
    expect(sectionIds().slice(0, 3)).toEqual(['start', 'roles', 'menu']);
  });

  test('moves focus to the h1 on arrival, like the other pages', async () => {
    api();
    show();
    const h1 = await screen.findByRole('heading', { level: 1 });
    await waitFor(() => expect(h1).toHaveFocus());
  });

  test('the contents on a phone is a disclosure that opens and closes', async () => {
    api();
    show();
    const toggle = await screen.findByRole('button', { name: t('guide.page.contentsShow') });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: t('guide.page.contentsHide') })).toHaveAttribute('aria-expanded', 'true');
  });

  test('prices are read live: the running offer and the regular price, and the discount tiers from lib/pricing.js', async () => {
    api({ offer: OFFER });
    show();
    const sub = await screen.findByRole('region', { name: new RegExp(t('guide.sections', { returnObjects: true }).find((s) => s.id === 'subscription').title) });
    await waitFor(() => expect(within(sub).getAllByText(new RegExp(formatTaka(149_900))).length).toBeGreaterThan(0));
    expect(within(sub).getAllByText(new RegExp(formatTaka(199_900))).length).toBeGreaterThan(0);
    for (const tier of GROUP_DISCOUNT_TIERS) expect(within(sub).getAllByText(new RegExp(`${tier.percent}`)).length).toBeGreaterThan(0);
    expect(within(sub).getAllByText(new RegExp(formatTaka(500_000))).length).toBeGreaterThan(0); // setup
    expect(within(sub).getAllByText(new RegExp(formatTaka(100_000))).length).toBeGreaterThan(0); // each extra outlet
  });

  test('falls back to the static regular price when the offer cannot be loaded', async () => {
    api({ 'GET /public/offer': () => apiError(500, 'INTERNAL') });
    show();
    const sub = await screen.findByRole('region', { name: new RegExp(t('guide.sections', { returnObjects: true }).find((s) => s.id === 'subscription').title) });
    expect(REGULAR_FALLBACK_PAISA).toBe(199_900);
    await waitFor(() => expect(within(sub).getAllByText(new RegExp(formatTaka(REGULAR_FALLBACK_PAISA))).length).toBeGreaterThan(0));
    expect(within(sub).queryByText(new RegExp(formatTaka(149_900)))).not.toBeInTheDocument();
  });

  test('what is not built yet says "coming" with no date', async () => {
    api();
    show();
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getAllByText(t('guide.labels.soon')).length).toBeGreaterThanOrEqual(3);
  });

  test('never prints a phone or pay number anywhere in the guide', async () => {
    api();
    const { container } = show();
    await screen.findByRole('heading', { level: 1 });
    const text = container.textContent;
    expect(text).not.toMatch(/(\+?88)?01[3-9]\d{8}/);
    expect(text).not.toMatch(/[০-৯]{11}/);
    expect(text).not.toMatch(/\+?৮৮০?১[৩-৯][০-৯]{8}/);
    // ... in either language, straight from the locale files.
    for (const lng of ['bn', 'en']) {
      const raw = JSON.stringify(i18n.getDataByLanguage(lng));
      expect(raw).not.toMatch(/01[3-9]\d{8}/);
      expect(raw).not.toMatch(/[০-৯]{11}/);
    }
  });

  test('shows the way back when the checklist was closed, and reopening clears it', async () => {
    localStorage.setItem(KEY, JSON.stringify({ dismissed: true, qrPrinted: false }));
    api();
    show();
    fireEvent.click(await screen.findByRole('button', { name: t('guide.page.reopen') }));
    expect(JSON.parse(localStorage.getItem(KEY))).toMatchObject({ dismissed: false });
    await waitFor(() => expect(screen.queryByRole('button', { name: t('guide.page.reopen') })).not.toBeInTheDocument());
  });

  test('a manager sees the guide but no link into owner-only pages (staff, settings, subscription, outlets)', async () => {
    api();
    show({ ...OWNER, role: 'manager' });
    await screen.findByRole('heading', { level: 1 });
    for (const to of ['/admin/staff', '/admin/settings', '/admin/subscription', '/admin/outlets']) {
      expect(document.querySelector(`a[href="${to}"]`)).toBeNull();
    }
    expect(document.querySelector('a[href="/admin/menu"]')).not.toBeNull();
  });

  describe('PDF', () => {
    let print;
    beforeEach(() => {
      print = vi.spyOn(window, 'print').mockImplementation(() => {});
    });
    afterEach(() => print.mockRestore());

    test('the button names the file after the restaurant, prints the WHOLE manual, and puts the title back on afterprint', async () => {
      api();
      const { container } = show();
      await screen.findByRole('heading', { level: 1 });
      await new Promise((r) => setTimeout(r, 50)); // the restaurant's name (GET /restaurant) must be in before the file name is composed
      let titleDuringPrint = null;
      print.mockImplementation(() => {
        titleDuringPrint = document.title;
      });
      fireEvent.click(screen.getByRole('button', { name: t('guide.page.pdf') }));

      expect(print).toHaveBeenCalledTimes(1);
      expect(titleDuringPrint).toMatch(/^RestoQR-/);
      expect(titleDuringPrint).toContain('পদ্মাপাড়');

      // The print layout is in the page: cover, the downloader's own name and role, and every section.
      const layout = container.querySelector('[data-print-guide]');
      expect(layout).toBeInTheDocument();
      expect(layout).toHaveTextContent(t('guide.print.cover'));
      expect(layout).toHaveTextContent('Rahim Uddin');
      expect(layout).toHaveTextContent(t('roles.owner'));
      expect(layout.querySelector('.guide-cover dl')).toHaveTextContent(/\d{1,2}[:.]\d{2}/); // the time of the download, Dhaka
      expect(layout.querySelectorAll('section[id^="guide-"]')).toHaveLength(sectionIds().length);
      expect(layout.querySelector('thead')).toBeInTheDocument();
      expect(layout.querySelector('tfoot')).toHaveTextContent('Rahim Uddin');

      // afterprint restores the title and removes the layout.
      act(() => {
        window.dispatchEvent(new Event('afterprint'));
      });
      expect(document.title).toBe(`${t('guide.page.title')} · RestoQR`); // the page's own tab title comes back (it is set by the page, not by the layout)
      expect(container.querySelector('[data-print-guide]')).toBeNull();
    });

    test("the print layout shows only the signed-in person's own name and role, no one else's details", async () => {
      api();
      const { container } = show({ ...OWNER, name: 'Karim Hossain', role: 'manager' });
      await screen.findByRole('heading', { level: 1 });
      fireEvent.click(screen.getByRole('button', { name: t('guide.page.pdf') }));
      const layout = container.querySelector('[data-print-guide]');
      expect(layout).toHaveTextContent('Karim Hossain');
      expect(layout).toHaveTextContent(t('roles.manager'));
      expect(layout.textContent).not.toMatch(/01[3-9]\d{8}/);
      expect(layout.textContent).not.toMatch(/@/);
    });

    test("the browser's own Print command (before and after print) also prints the whole manual", async () => {
      api();
      const { container } = show();
      await screen.findByRole('heading', { level: 1 });
      expect(container.querySelector('[data-print-guide]')).toBeNull();
      act(() => {
        window.dispatchEvent(new Event('beforeprint'));
      });
      expect(container.querySelector('[data-print-guide]')).toBeInTheDocument();
      act(() => {
        window.dispatchEvent(new Event('afterprint'));
      });
      expect(container.querySelector('[data-print-guide]')).toBeNull();
      expect(print).not.toHaveBeenCalled();
    });
  });
});
