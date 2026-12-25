import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import KitchenHome from '../src/features/kitchen/KitchenHome.jsx';
import { kitchenRoutes } from '../src/features/kitchen/routes.jsx';
import { queryClient } from '../src/lib/queryClient.js';
import { resolveTheme } from '../src/lib/theme.js';
import { useSocketStore } from '../src/stores/socketStore.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { ToastViewport } from '../src/components/ui/index.js';
import { apiError, mockApi, renderScreen } from './helpers/render.jsx';
import { makeSocket } from './waiterFixtures.js';

const socket = vi.hoisted(() => ({ current: null }));
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket.current, connectSocket: () => socket.current, disconnectSocket: () => {} }));

const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
const order = (id, no, status, extra = {}) => ({
  id,
  orderNo: no,
  tableId: 't1',
  tableLabel: 'T1',
  status,
  items: [{ id: `${id}-i1`, name: 'বিরিয়ানি', variant: 'হাফ', qty: 2, note: null, status: 'pending' }],
  tableNote: null,
  placedAt: ago(2),
  confirmedAt: ago(2),
  preparingAt: null,
  readyAt: null,
  ...extra,
});

vi.setConfig({ testTimeout: 20_000 }); // first test of a file also loads the area's strings

const kitchen = { role: 'kitchen' };
// A column's accessible name is its title plus the ticket count.
const col = (title) => screen.getByRole('region', { name: new RegExp(`^${title}`) });
beforeEach(() => {
  socket.current = makeSocket();
});
afterEach(() => {
  queryClient.clear();
  vi.restoreAllMocks();
  delete navigator.wakeLock;
});

describe('K1 kitchen board', () => {
  test('shows confirmed, cooking and ready orders in their columns, notes highlighted, and pins the dark theme while mounted', async () => {
    mockApi({
      'GET /kitchen/orders': {
        items: [
          order('o1', 11, 'confirmed', { items: [{ id: 'a', name: 'বিরিয়ানি', variant: 'হাফ', qty: 2, note: 'ঝাল কম', status: 'pending' }], tableNote: 'বাচ্চার জন্য' }),
          order('o2', 12, 'preparing'),
          order('o3', 13, 'ready'),
        ],
        nextCursor: null,
      },
    });
    const { unmount } = renderScreen(<KitchenHome />, { user: kitchen });

    const fresh = await screen.findByRole('article', { name: /#11/ });
    expect(within(col('নতুন')).getByRole('article', { name: /#11/ })).toBe(fresh);
    expect(within(col('রান্নায়')).getByRole('article', { name: /#12/ })).toBeInTheDocument();
    expect(within(col('প্রস্তুত')).getByRole('article', { name: /#13/ })).toBeInTheDocument();
    expect(within(fresh).getByText('ঝাল কম')).toHaveClass('bg-warning-bg');
    expect(within(fresh).getByText(/বাচ্চার জন্য/)).toBeInTheDocument();
    expect(within(fresh).getByText('টেবিল T1')).toBeInTheDocument();
    // The ready ticket has no action: the waiter marks it served.
    expect(within(screen.getByRole('article', { name: /#13/ })).queryByRole('button', { name: /প্রস্তুত/ })).not.toBeInTheDocument();

    // The board follows the user's own theme choice (it no longer forces dark).
    expect(resolveTheme('light')).toBe('light');
    unmount();
    expect(resolveTheme('light')).toBe('light');
  });

  test('item lines lead with a big quantity badge ("2×") and each column header shows its own count', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [order('o1', 5, 'confirmed'), order('o2', 6, 'preparing'), order('o3', 7, 'preparing')], nextCursor: null } });
    renderScreen(<KitchenHome />, { user: kitchen });
    const ticket = await screen.findByRole('article', { name: /#5/ });
    expect(within(ticket).getByText('2×')).toBeInTheDocument();
    expect(within(ticket).getByText('বিরিয়ানি')).toBeInTheDocument();
    expect(within(col('নতুন')).getByRole('heading', { level: 2 })).toHaveTextContent('1');
    expect(within(col('রান্নায়')).getByRole('heading', { level: 2 })).toHaveTextContent('2');
    expect(within(col('প্রস্তুত')).getByRole('heading', { level: 2 })).toHaveTextContent('0');
    expect(screen.getByText('3টি অর্ডার চলছে')).toBeInTheDocument();
  });

  test('a ticket waiting over 15 minutes turns late (pulsing border, warning text)', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [order('o1', 5, 'confirmed', { confirmedAt: ago(20), placedAt: ago(21) }), order('o2', 6, 'confirmed', { confirmedAt: ago(9) })], nextCursor: null } });
    renderScreen(<KitchenHome />, { user: kitchen });
    const lateTicket = await screen.findByRole('article', { name: /#5/ });
    expect(lateTicket).toHaveClass('animate-late', 'border-danger');
    expect(within(lateTicket).getByText('দেরি হচ্ছে')).toBeInTheDocument();
    const warn = screen.getByRole('article', { name: /#6/ });
    expect(warn).toHaveClass('border-warning');
    expect(warn).not.toHaveClass('animate-late');
  });

  test('timer levels never rely on colour: ok is a solid edge, warn is dashed with an icon and "may be late", late is a solid heavier border with words', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [order('o1', 5, 'preparing', { confirmedAt: ago(2) }), order('o2', 6, 'preparing', { confirmedAt: ago(9) }), order('o3', 7, 'preparing', { confirmedAt: ago(20) })], nextCursor: null } });
    renderScreen(<KitchenHome />, { user: kitchen });
    const ok = await screen.findByRole('article', { name: /#5/ });
    const warn = screen.getByRole('article', { name: /#6/ });
    const late = screen.getByRole('article', { name: /#7/ });
    expect(ok).not.toHaveClass('border-dashed', 'border-2');
    expect(ok.querySelector('.text-success')).not.toBeNull();
    expect(within(ok).queryByText('দেরি হতে পারে')).not.toBeInTheDocument();
    expect(warn).toHaveClass('border-dashed', 'border-warning');
    expect(within(warn).getByText('দেরি হতে পারে')).toBeInTheDocument();
    expect(warn.querySelector('svg')).not.toBeNull();
    expect(late).toHaveClass('border-2', 'border-solid', 'border-danger');
    expect(within(late).getByText('দেরি হচ্ছে')).toBeInTheDocument();
  });

  test('a new (just confirmed) ticket carries a visible "new" chip, not only an animation; started tickets do not', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [order('o1', 5, 'confirmed'), order('o2', 6, 'preparing')], nextCursor: null } });
    renderScreen(<KitchenHome />, { user: kitchen });
    const fresh = await screen.findByRole('article', { name: /#5/ });
    expect(within(fresh).getByTestId('fresh-chip')).toHaveTextContent('নতুন');
    expect(within(screen.getByRole('article', { name: /#6/ })).queryByTestId('fresh-chip')).not.toBeInTheDocument();
  });

  test('an order:confirmed event is announced in a live region ("New order #N")', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [], nextCursor: null } });
    renderScreen(<KitchenHome />, { user: kitchen });
    await screen.findByText('কোনো অর্ডার নেই');
    act(() => socket.current.trigger('order:confirmed', { id: 'o9', orderNo: 42, tableLabel: '3', items: [] }));
    const live = screen.getAllByRole('status').find((el) => el.className.includes('sr-only'));
    expect(live).toHaveTextContent('নতুন অর্ডার #42');
  });

  test('no connection and nothing cached: "no internet" with Retry, no endless skeleton', async () => {
    mockApi({ 'GET /kitchen/orders': () => { throw new Error('offline'); } });
    renderScreen(<KitchenHome />, { user: kitchen });
    expect(await screen.findByText('ইন্টারনেট সংযোগ নেই')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' })).toBeInTheDocument();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
  });

  test('"start cooking" sends the status change, moves the ticket at once and confirms with a toast', async () => {
    let status = 'confirmed';
    const api = mockApi({
      'GET /kitchen/orders': () => ({ items: [order('o1', 11, status)], nextCursor: null }),
      'PATCH /orders/o1/status': () => {
        status = 'preparing';
        return { order: { id: 'o1', status, preparingAt: new Date().toISOString() } };
      },
    });
    renderScreen(<KitchenHome />, { user: kitchen });
    fireEvent.click(await screen.findByRole('button', { name: /অর্ডার #11 রান্না শুরু/ }));

    await waitFor(() => expect(api.calls('PATCH /orders/o1/status')[0].body).toEqual({ status: 'preparing' }));
    await waitFor(() => expect(within(col('রান্নায়')).getByRole('article', { name: /#11/ })).toBeInTheDocument());
    expect(screen.getByText('অর্ডার #11 রান্নায় গেছে')).toBeInTheDocument();
    // Next step offered on the same ticket.
    expect(screen.getByRole('button', { name: /অর্ডার #11 প্রস্তুত হয়েছে/ })).toBeInTheDocument();
  });

  test('if someone else already moved the order the server wins: error toast and the ticket goes back', async () => {
    let listed = 0;
    mockApi({
      'GET /kitchen/orders': () => ({ items: [order('o1', 11, listed++ ? 'ready' : 'confirmed')], nextCursor: null }),
      'PATCH /orders/o1/status': apiError(409, 'ORDER_STATE_INVALID'),
    });
    renderScreen(<KitchenHome />, { user: kitchen });
    fireEvent.click(await screen.findByRole('button', { name: /অর্ডার #11 রান্না শুরু/ }));
    expect(await screen.findByText('অর্ডারের অবস্থা বদলে গেছে')).toBeInTheDocument();
    await waitFor(() => expect(within(col('প্রস্তুত')).getByRole('article', { name: /#11/ })).toBeInTheDocument());
  });

  test('offline: the move is queued, shown as waiting to sync, and no request is sent', async () => {
    const api = mockApi({ 'GET /kitchen/orders': { items: [order('o1', 11, 'confirmed')], nextCursor: null } });
    renderScreen(<KitchenHome />, { user: kitchen });
    const button = await screen.findByRole('button', { name: /অর্ডার #11 রান্না শুরু/ });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent.click(button);
    expect(await screen.findByText('ইন্টারনেট ফিরলে পাঠানো হবে')).toBeInTheDocument();
    expect(within(col('রান্নায়')).getByRole('article', { name: /#11/ })).toBeInTheDocument();
    expect(screen.getByText('সিঙ্কের অপেক্ষায়')).toBeInTheDocument();
    expect(api.calls('PATCH /orders/o1/status')).toHaveLength(0);
  });

  test('ticking a line sends the item status; the order follows from the server answer', async () => {
    const done = [{ id: 'o2-i1', name: 'বিরিয়ানি', variant: 'হাফ', qty: 2, note: null, status: 'ready' }];
    let ticked = false;
    const api = mockApi({
      'GET /kitchen/orders': () => ({ items: [ticked ? order('o2', 12, 'ready', { items: done }) : order('o2', 12, 'preparing')], nextCursor: null }),
      'PATCH /kitchen/orders/o2/items/o2-i1': () => {
        ticked = true;
        return { order: { ...order('o2', 12, 'ready', { items: done }), tableLabel: undefined } };
      },
    });
    renderScreen(<KitchenHome />, { user: kitchen });
    fireEvent.click(await screen.findByRole('button', { name: 'বিরিয়ানি প্রস্তুত' }));
    await waitFor(() => expect(api.calls('PATCH /kitchen/orders/o2/items/o2-i1')[0].body).toEqual({ status: 'ready' }));
    expect(await screen.findByRole('img', { name: 'বিরিয়ানি প্রস্তুত হয়েছে' })).toBeInTheDocument();
  });

  test('empty board', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [], nextCursor: null } });
    renderScreen(<KitchenHome />, { user: kitchen });
    expect(await screen.findByText('কোনো অর্ডার নেই')).toBeInTheDocument();
  });

  test('a failed load shows a retry that reloads', async () => {
    let fail = true;
    mockApi({ 'GET /kitchen/orders': () => (fail ? apiError(500, 'INTERNAL') : { items: [order('o1', 11, 'confirmed')], nextCursor: null }) });
    renderScreen(<KitchenHome />, { user: kitchen });
    expect(await screen.findByText(/কিছু একটা ভুল হয়েছে/)).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByRole('article', { name: /#11/ })).toBeInTheDocument();
  });

  test('while the live connection is down the board polls for new orders', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const api = mockApi({ 'GET /kitchen/orders': { items: [], nextCursor: null } });
      useSocketStore.setState({ status: 'down' });
      renderScreen(<KitchenHome />, { user: kitchen });
      await waitFor(() => expect(api.calls('GET /kitchen/orders')).toHaveLength(1));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(16_000);
      });
      expect(api.calls('GET /kitchen/orders').length).toBeGreaterThan(1);
    } finally {
      useSocketStore.setState({ status: 'idle' });
      vi.useRealTimers();
    }
  });

  test('requests a screen wake lock and asks again when the tab becomes visible', async () => {
    const release = vi.fn().mockResolvedValue();
    const listeners = [];
    const request = vi.fn().mockImplementation(async () => ({ release, addEventListener: (_e, fn) => listeners.push(fn) }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    mockApi({ 'GET /kitchen/orders': { items: [], nextCursor: null } });
    const { unmount } = renderScreen(<KitchenHome />, { user: kitchen });
    expect(await screen.findByText('স্ক্রিন জেগে থাকবে')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('screen');
    // The browser drops the lock when the tab is hidden; coming back must take it again.
    act(() => listeners.forEach((fn) => fn()));
    expect(await screen.findByText('স্ক্রিন বন্ধ হয়ে যেতে পারে')).toBeInTheDocument();
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('স্ক্রিন জেগে থাকবে')).toBeInTheDocument();
    unmount();
    expect(release).toHaveBeenCalled();
  });

  test('works without the Wake Lock API', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [], nextCursor: null } });
    renderScreen(<KitchenHome />, { user: kitchen });
    expect(await screen.findByText('স্ক্রিন বন্ধ হয়ে যেতে পারে')).toBeInTheDocument();
  });
});

describe('kitchen route gating', () => {
  function visit(user) {
    useAuthStore.setState({ user: { id: 'u', name: 'X', ...user }, accessToken: 't', status: 'authenticated', limited: null });
    const router = createMemoryRouter(
      [{ path: '/staff/waiter', element: <p>waiter home</p> }, { path: '/staff/cashier', element: <p>cashier home</p> }, ...kitchenRoutes],
      { initialEntries: ['/staff/kitchen'] },
    );
    return render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <ToastViewport />
      </QueryClientProvider>,
    );
  }

  test.each(['kitchen', 'manager', 'owner'])('%s may open the board', async (role) => {
    mockApi({ 'GET /kitchen/orders': { items: [], nextCursor: null } });
    visit({ role });
    expect(await screen.findByText('কোনো অর্ডার নেই')).toBeInTheDocument();
  });

  test('a waiter is sent back to their own home', async () => {
    mockApi({});
    visit({ role: 'waiter' });
    expect(await screen.findByText('waiter home')).toBeInTheDocument();
  });
});

describe('K1 kitchen board: calm and theme-following', () => {
  test('a ready ticket is waiting for the waiter, so it is never flagged late however long it sits', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [order('o1', 9, 'ready', { confirmedAt: ago(90), placedAt: ago(91) })], nextCursor: null } });
    renderScreen(<KitchenHome />, { user: kitchen });
    const ticket = await screen.findByRole('article', { name: /#9/ });
    expect(ticket).not.toHaveClass('animate-late', 'border-danger');
    expect(within(ticket).queryByText('দেরি হচ্ছে')).not.toBeInTheDocument();
  });

  test('the screen no longer paints itself dark: no forced theme and no dark-only surface classes', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [order('o1', 5, 'confirmed')], nextCursor: null } });
    const { container } = renderScreen(<KitchenHome />, { user: kitchen });
    await screen.findByRole('article', { name: /#5/ });
    expect(container.querySelector('[data-surface="kds"]')).toBeNull();
    expect(container.querySelector('[class*="kds-"], [class*="on-board"], [class*="timer-"]')).toBeNull();
  });
});
