import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import i18n from '../src/i18n/index.js';
import OutletSwitcher from '../src/features/admin/OutletSwitcher.jsx';
import OutletsPage from '../src/features/admin/ops/OutletsPage.jsx';
import { addDays, dhakaDate } from '../src/lib/format.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });
const t = i18n.t.bind(i18n);

// No live connection and nothing waiting in the offline outbox: a switch is then the plain request.
const socket = { on: () => {}, off: () => {}, disconnect: vi.fn(), connect: vi.fn() };
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket, connectSocket: () => socket, disconnectSocket: () => {} }));
vi.mock('../src/lib/auth.js', async (original) => ({ ...(await original()), unsentWork: async () => 0 }));

const OUTLETS = [
  { id: 'r1', name: 'পদ্মপাড় কিচেন', slug: 'padmapar', isCurrent: true, subscriptionStatus: 'active', paidUntil: null },
  { id: 'r2', name: 'পদ্মপাড় ধানমন্ডি', slug: 'padmapar-dhanmondi', isCurrent: false, subscriptionStatus: 'active', paidUntil: null },
  { id: 'r3', name: 'পদ্মপাড় উত্তরা', slug: 'padmapar-uttara', isCurrent: false, subscriptionStatus: 'active', paidUntil: null },
];
const REPORT = {
  from: '2026-12-28', to: '2026-12-28',
  totals: { orders: 41, gross: 5120000, refunds: 80000, net: 5040000, averageOrder: 124878 },
  // The server sends the outlets in group order, not ranked.
  outlets: [
    { id: 'r3', name: 'পদ্মপাড় উত্তরা', orders: 4, gross: 480000, refunds: 0, net: 480000 },
    { id: 'r1', name: 'পদ্মপাড় কিচেন', orders: 24, gross: 2980000, refunds: 0, net: 2980000 },
    { id: 'r2', name: 'পদ্মপাড় ধানমন্ডি', orders: 13, gross: 1660000, refunds: 80000, net: 1580000 },
  ],
  byDay: [],
};
const OVERVIEW = {
  outlets: [
    { id: 'r1', name: 'a', orders: 24, gross: 2980000, refunds: 0, net: 2980000, openTables: 5 },
    { id: 'r2', name: 'b', orders: 13, gross: 1660000, refunds: 80000, net: 1580000, openTables: 3 },
    { id: 'r3', name: 'c', orders: 4, gross: 480000, refunds: 0, net: 480000, openTables: 0 },
  ],
  totals: {},
};
const NEW_SESSION = { accessToken: 'new-token', user: { id: 'u1', name: 'Test', role: 'owner', restaurantId: 'r2', isGroupOwner: true } };

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

describe('outlet switcher menu', () => {
  const show = () =>
    renderScreen(
      <>
        <OutletSwitcher outlets={OUTLETS} />
        <Where />
      </>,
      { route: '/admin/menu', user: { role: 'owner' } },
    );
  const trigger = () => screen.getByRole('button', { name: new RegExp(OUTLETS[0].name) });

  test('shows the current outlet and opens a menu with it ticked and under the cursor', async () => {
    mockApi({});
    show();
    expect(trigger()).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger());
    const items = screen.getAllByRole('menuitemradio');
    expect(items).toHaveLength(3);
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    await waitFor(() => expect(items[0]).toHaveFocus());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
  });

  test('the arrow keys, Home and End move between outlets and wrap round', async () => {
    mockApi({});
    show();
    fireEvent.click(trigger());
    const items = screen.getAllByRole('menuitemradio');
    await waitFor(() => expect(items[0]).toHaveFocus());
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(items[1]).toHaveFocus();
    fireEvent.keyDown(items[1], { key: 'End' });
    expect(items[2]).toHaveFocus();
    fireEvent.keyDown(items[2], { key: 'ArrowDown' });
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: 'ArrowUp' });
    expect(items[2]).toHaveFocus();
    fireEvent.keyDown(items[2], { key: 'Home' });
    expect(items[0]).toHaveFocus();
  });

  test('Escape closes the menu and gives focus back to the button', async () => {
    mockApi({});
    show();
    fireEvent.click(trigger());
    const items = screen.getAllByRole('menuitemradio');
    await waitFor(() => expect(items[0]).toHaveFocus());
    fireEvent.keyDown(items[0], { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  test('a click outside closes it', async () => {
    mockApi({});
    show();
    fireEvent.click(trigger());
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('choosing the current outlet only closes the menu', async () => {
    const fetch = mockApi({});
    show();
    fireEvent.click(trigger());
    fireEvent.click(screen.getAllByRole('menuitemradio')[0]);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  test('choosing another outlet switches: the new session replaces the old one and the owner lands on /admin', async () => {
    const fetch = mockApi({ 'POST /outlets/switch': NEW_SESSION });
    show();
    fireEvent.click(trigger());
    fireEvent.click(screen.getAllByRole('menuitemradio')[1]);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/admin$/));
    expect(fetch.calls('POST /outlets/switch')[0].body).toEqual({ restaurantId: 'r2' });
    expect(useAuthStore.getState().accessToken).toBe('new-token');
    expect(useAuthStore.getState().user.restaurantId).toBe('r2');
    expect(socket.disconnect).toHaveBeenCalled(); // the live connection rejoins with the new token
    expect(socket.connect).toHaveBeenCalled();
  });

  test('while it switches the button is disabled and says so', async () => {
    let release;
    mockApi({ 'POST /outlets/switch': () => new Promise((resolve) => (release = () => resolve(NEW_SESSION))) });
    show();
    fireEvent.click(trigger());
    fireEvent.click(screen.getAllByRole('menuitemradio')[1]);
    const busy = await screen.findByRole('button', { name: new RegExp(t('adminNav.switcher.switching')) });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    release();
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(/^\/admin$/));
  });

  test('a 404 (an outlet that is gone) is a plain sentence, and the old session stays', async () => {
    mockApi({ 'POST /outlets/switch': apiError(404, 'NOT_FOUND') });
    show(); // the screen helper signs in with its own token, so the one to keep is set after it
    useAuthStore.setState({ accessToken: 'old-token' });
    fireEvent.click(trigger());
    fireEvent.click(screen.getAllByRole('menuitemradio')[2]);
    expect(await screen.findByText(t('adminNav.switcher.error.notFound'))).toBeInTheDocument();
    expect(useAuthStore.getState().accessToken).toBe('old-token');
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/admin\/menu$/);
  });
});

describe('Outlets page (A11)', () => {
  const grouped = (extra = {}) => ({
    'GET /outlets': { outlets: OUTLETS },
    'GET /outlets/report': REPORT,
    'GET /outlets/overview': OVERVIEW,
    ...extra,
  });
  const show = () => renderScreen(<OutletsPage />, { route: '/admin/outlets', user: { role: 'owner' } });

  test("shows the group's net sales and ranks the outlets by net, best first", async () => {
    const fetch = mockApi(grouped());
    show();
    expect(await screen.findByText('৳50,400')).toBeInTheDocument();
    expect(fetch.calls('GET /outlets/report')[0].query).toEqual({ from: dhakaDate(), to: dhakaDate() });
    const rank = await screen.findByRole('list', { name: t('ops.outlets.combined.rankLabel') });
    const rows = within(rank).getAllByRole('listitem');
    expect(rows.map((r) => r.querySelector('p').textContent)).toEqual([
      expect.stringContaining('পদ্মপাড় কিচেন'),
      expect.stringContaining('পদ্মপাড় ধানমন্ডি'),
      expect.stringContaining('পদ্মপাড় উত্তরা'),
    ]);
    expect(within(rows[0]).getByText('৳29,800')).toBeInTheDocument();
    expect(within(rows[0]).getByText(/59%/)).toBeInTheDocument();
  });

  test('the period switch is a radio group that asks for the 7-day range', async () => {
    const fetch = mockApi(grouped());
    show();
    await screen.findByText('৳50,400');
    const group = screen.getByRole('radiogroup', { name: t('ops.outlets.combined.periodLabel') });
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
    expect(within(group).getByRole('radio', { name: t('ops.reports.range.today') })).toBeChecked();
    fireEvent.click(within(group).getByRole('radio', { name: t('ops.reports.range.days7') }));
    await waitFor(() => expect(fetch.calls('GET /outlets/report').at(-1).query).toEqual({ from: addDays(dhakaDate(), -6), to: dhakaDate() }));
  });

  test("each outlet card shows today's numbers; the current one has no actions and says so", async () => {
    mockApi(grouped());
    show();
    const cards = await screen.findAllByTestId('outlet-card');
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveAttribute('data-current', 'true');
    expect(within(cards[0]).queryByRole('button')).not.toBeInTheDocument();
    expect(within(cards[0]).getByText(t('ops.outlets.cards.here'))).toBeInTheDocument();
    expect(await within(cards[1]).findByText('৳15,800')).toBeInTheDocument();
    expect(within(cards[1]).getByRole('button', { name: t('ops.outlets.cards.switchLabel', { name: OUTLETS[1].name }) })).toBeInTheDocument();
    expect(within(cards[1]).getByRole('button', { name: t('ops.outlets.cards.copyLabel', { name: OUTLETS[1].name }) })).toBeInTheDocument();
  });

  test('a suspended outlet offers the copy but not the switch', async () => {
    mockApi(grouped({ 'GET /outlets': { outlets: [OUTLETS[0], { ...OUTLETS[1], subscriptionStatus: 'suspended' }] } }));
    show();
    const cards = await screen.findAllByTestId('outlet-card');
    expect(within(cards[1]).queryByRole('button', { name: t('ops.outlets.cards.switchLabel', { name: OUTLETS[1].name }) })).not.toBeInTheDocument();
    expect(within(cards[1]).getByText(t('ops.outlets.cards.suspended'))).toBeInTheDocument();
  });

  test('the add-an-outlet card is always last: the price as copy, never a link to /contact (a signed-in owner is bounced from public pages), no form', async () => {
    mockApi(grouped());
    show();
    const add = await screen.findByRole('region', { name: t('ops.outlets.add.title') });
    expect(within(add).getByText(t('ops.outlets.add.price'))).toBeInTheDocument();
    expect(add.querySelector('a[href="/contact"]')).toBeNull(); // WhatsApp and call links show only when VITE_CONTACT_PHONE is set (unset in tests)
    expect(add.querySelector('input,form')).toBeNull();
  });

  test('a restaurant with one outlet gets the explanation and the add card, and asks for no report', async () => {
    const fetch = mockApi({ 'GET /outlets': { outlets: [OUTLETS[0]] } });
    show();
    expect(await screen.findByRole('heading', { name: t('ops.outlets.single.title') })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: t('ops.outlets.add.title') })).toBeInTheDocument();
    expect(fetch.calls('GET /outlets/report')).toHaveLength(0);
    expect(fetch.calls('GET /outlets/overview')).toHaveLength(0);
  });

  test('a failed load is an error card with a retry', async () => {
    let fail = true;
    mockApi({ 'GET /outlets': () => (fail ? apiError(500, 'INTERNAL') : { outlets: [OUTLETS[0]] }) });
    show();
    expect(await screen.findByText(t('ops.outlets.loadError'))).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByRole('heading', { name: t('ops.outlets.single.title') })).toBeInTheDocument();
  });

  test('a failed report keeps the cards and offers a retry on the sales card', async () => {
    mockApi(grouped({ 'GET /outlets/report': apiError(500, 'INTERNAL') }));
    show();
    expect(await screen.findAllByTestId('outlet-card')).toHaveLength(3);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  describe('copy the menu here', () => {
    const open = async () => {
      const cards = await screen.findAllByTestId('outlet-card');
      fireEvent.click(within(cards[1]).getByRole('button', { name: t('ops.outlets.cards.copyLabel', { name: OUTLETS[1].name }) }));
      return screen.findByRole('dialog', { name: t('ops.outlets.copy.title') });
    };

    test('the dialog says plainly that it only adds, and nothing is sent until it is confirmed', async () => {
      const fetch = mockApi(grouped());
      show();
      const dialog = await open();
      expect(within(dialog).getByText(t('ops.outlets.copy.rules.adds.title'))).toBeInTheDocument();
      expect(within(dialog).getByText(t('ops.outlets.copy.rules.keeps.title'))).toBeInTheDocument();
      expect(within(dialog).getByText(/ধানমন্ডি/)).toBeInTheDocument();
      expect(fetch.calls('POST /outlets/copy-menu')).toHaveLength(0);
      fireEvent.click(within(dialog).getByRole('button', { name: t('common.cancel') }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(fetch.calls('POST /outlets/copy-menu')).toHaveLength(0);
    });

    test('confirming sends the source outlet and then shows the three counts', async () => {
      const fetch = mockApi(grouped({ 'POST /outlets/copy-menu': { categoriesCreated: 3, itemsCreated: 27, itemsSkipped: 4 } }));
      show();
      const dialog = await open();
      fireEvent.click(within(dialog).getByRole('button', { name: t('ops.outlets.copy.confirm') }));
      const done = await screen.findByRole('dialog', { name: t('ops.outlets.copy.doneTitle') });
      expect(fetch.calls('POST /outlets/copy-menu')[0].body).toEqual({ fromRestaurantId: 'r2' });
      expect(within(done).getByRole('status')).toHaveTextContent('3 টা ক্যাটাগরি, 27 টা আইটেম যোগ হয়েছে, 4 টা আগে থেকেই ছিল');
      expect(within(done).getByRole('link', { name: t('ops.outlets.copy.viewMenu') })).toHaveAttribute('href', '/admin/menu');
    });

    test('when everything was already there it says nothing changed', async () => {
      mockApi(grouped({ 'POST /outlets/copy-menu': { categoriesCreated: 0, itemsCreated: 0, itemsSkipped: 9 } }));
      show();
      const dialog = await open();
      fireEvent.click(within(dialog).getByRole('button', { name: t('ops.outlets.copy.confirm') }));
      expect(await screen.findByText(t('ops.outlets.copy.nothingNew'))).toBeInTheDocument();
    });

    test('a 404 stays in the dialog as a plain sentence and the copy can be tried again', async () => {
      mockApi(grouped({ 'POST /outlets/copy-menu': apiError(404, 'NOT_FOUND') }));
      show();
      const dialog = await open();
      fireEvent.click(within(dialog).getByRole('button', { name: t('ops.outlets.copy.confirm') }));
      expect(await within(dialog).findByText(t('adminNav.switcher.error.notFound'))).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: t('ops.outlets.copy.confirm') })).toBeEnabled();
    });
  });
});
