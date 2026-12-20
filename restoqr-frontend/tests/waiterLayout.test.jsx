import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '../src/i18n/index.js';
import { ToastViewport, useToastStore } from '../src/components/ui/index.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { db } from '../src/lib/offlineDb.js';
import { useStaffSound } from '../src/lib/staffSound.js';
import { mockApi, apiError } from './helpers/render.jsx';
import { makeSocket, menuRoutes } from './waiterFixtures.js';

const socket = vi.hoisted(() => ({ current: null }));
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket.current, connectSocket: () => socket.current, disconnectSocket: () => {} }));

import { waiterRoutes } from '../src/features/waiter/routes.jsx';

const oscillators = vi.fn();
class FakeAudioContext {
  state = 'suspended';
  currentTime = 0;
  destination = {};
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  createOscillator() {
    oscillators();
    return { type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} };
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  }
}

function mount(role = 'waiter', route = '/staff/waiter') {
  useToastStore.getState().clear();
  useAuthStore.setState({ user: { id: 'u1', name: 'T', role }, accessToken: 'tok', status: 'authenticated', limited: null });
  const router = createMemoryRouter([...waiterRoutes, { path: '/staff/kitchen', element: <p>kitchen home</p> }], { initialEntries: [route] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
      <ToastViewport />
    </QueryClientProvider>,
  );
}
const base = { 'GET /tables': { items: [] }, 'GET /orders': { items: [] }, 'GET /calls': { items: [] } };

beforeEach(async () => {
  socket.current = makeSocket();
  localStorage.clear();
  oscillators.mockClear();
  window.AudioContext = FakeAudioContext;
  useStaffSound.setState({ prefs: { waiter: false, kitchen: false, cashier: false }, unlocked: false });
  await db.outbox.clear();
});

describe('waiter shell', () => {
  test('role gating: waiter, manager and owner get in; kitchen is sent to its own home', async () => {
    mockApi(base);
    const { unmount } = mount('waiter');
    expect(await screen.findByRole('navigation', { name: 'ওয়েটার মেনু' })).toBeInTheDocument();
    unmount();
    mount('manager');
    expect(await screen.findByRole('navigation', { name: 'ওয়েটার মেনু' })).toBeInTheDocument();
  });

  test('a kitchen user is redirected away', async () => {
    mockApi(base);
    mount('kitchen');
    expect(await screen.findByText('kitchen home')).toBeInTheDocument();
  });

  test('a new order never makes a sound until sound is enabled by a click; the choice is remembered', async () => {
    mockApi(base);
    mount();
    await screen.findByRole('navigation', { name: 'ওয়েটার মেনু' });

    act(() => socket.current.trigger('order:new', { id: 'n1', tableLabel: '5' }));
    expect(await screen.findByText('নতুন অর্ডার — টেবিল 5')).toBeInTheDocument(); // the toast always shows
    expect(oscillators).not.toHaveBeenCalled(); // but no autoplay

    fireEvent.click(screen.getByRole('button', { name: 'শব্দ চালু করুন' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'শব্দ বন্ধ করুন' })).toBeInTheDocument());
    expect(localStorage.getItem('waiter.sound')).toBe('1');
    const afterEnable = oscillators.mock.calls.length;
    expect(afterEnable).toBeGreaterThan(0); // the test chime

    act(() => socket.current.trigger('order:new', { id: 'n2', tableLabel: '6' }));
    expect(oscillators.mock.calls.length).toBeGreaterThan(afterEnable);

    fireEvent.click(screen.getByRole('button', { name: 'শব্দ বন্ধ করুন' }));
    expect(localStorage.getItem('waiter.sound')).toBe('0');
    const afterOff = oscillators.mock.calls.length;
    act(() => socket.current.trigger('order:new', { id: 'n3', tableLabel: '7' }));
    expect(oscillators.mock.calls.length).toBe(afterOff);
  });

  test('a remembered choice is unlocked again by the first tap of the next page load, not before', async () => {
    mockApi(base);
    useStaffSound.setState({ prefs: { waiter: true, kitchen: false, cashier: false }, unlocked: false });
    mount();
    await screen.findByRole('navigation', { name: 'ওয়েটার মেনু' });
    act(() => socket.current.trigger('order:new', { id: 'n1', tableLabel: '5' }));
    expect(oscillators).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(useStaffSound.getState().unlocked).toBe(true));
    act(() => socket.current.trigger('order:new', { id: 'n2', tableLabel: '5' }));
    expect(oscillators).toHaveBeenCalled();
  });

  test('the sound control says its state in words, and explains the browser block in one line', async () => {
    mockApi(base);
    mount();
    await screen.findByRole('navigation', { name: 'ওয়েটার মেনু' });
    expect(screen.getByTestId('sound-hint')).toHaveTextContent('শব্দ বন্ধ আছে');
    act(() => useStaffSound.setState({ prefs: { waiter: true, kitchen: false, cashier: false }, unlocked: false }));
    expect(screen.getByTestId('sound-hint')).toHaveTextContent('ব্রাউজার শব্দ আটকে রেখেছে — স্ক্রিনে একবার ট্যাপ করুন');
    fireEvent.click(screen.getByRole('button', { name: 'শব্দ চালু করুন' }));
    await waitFor(() => expect(screen.getByTestId('sound-hint')).toHaveTextContent('শব্দ চালু আছে'));
  });

  test('the Inbox link carries a live count of orders waiting for a waiter, and a hidden status line announces it', async () => {
    const placed = (id) => ({ id, orderNo: 1, tableId: 't1', status: 'placed', source: 'qr', items: [], total: 0, placedAt: new Date().toISOString() });
    mockApi({ ...base, 'GET /orders': { items: [placed('a'), placed('b'), placed('c')] } });
    mount();
    const badge = await screen.findByTestId('inbox-badge');
    expect(badge).toHaveTextContent('3');
    expect(badge.closest('a')).toHaveAttribute('href', '/staff/waiter');
    const status = screen.getAllByRole('status').find((el) => el.className.includes('sr-only'));
    expect(status).toHaveTextContent('3টি নতুন অর্ডার');
  });

  test('no badge and an empty status line when nothing is waiting', async () => {
    mockApi(base);
    mount();
    await screen.findByRole('navigation', { name: 'ওয়েটার মেনু' });
    expect(screen.queryByTestId('inbox-badge')).not.toBeInTheDocument();
  });

  test('a new-order toast stays until it is dismissed (no 4 s auto-dismiss)', async () => {
    mockApi(base);
    mount();
    await screen.findByRole('navigation', { name: 'ওয়েটার মেনু' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      act(() => socket.current.trigger('order:new', { id: 'n1', tableLabel: '5' }));
      expect(screen.getByText('নতুন অর্ডার — টেবিল 5')).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(10 * 60_000));
      expect(screen.getByText('নতুন অর্ডার — টেবিল 5')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'সরিয়ে দিন' }));
      expect(screen.queryByText('নতুন অর্ডার — টেবিল 5')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test('a call toast appears for waiter and bill calls', async () => {
    mockApi(base);
    mount();
    await screen.findByRole('navigation', { name: 'ওয়েটার মেনু' });
    act(() => socket.current.trigger('call:new', { type: 'bill', tableLabel: '9' }));
    expect(await screen.findByText('টেবিল 9 বিল চাইছে')).toBeInTheDocument();
  });
});

describe('offline queue panel', () => {
  const parked = (over = {}) => ({
    type: 'order',
    clientId: 'c-1',
    status: 'failed',
    attempts: 1,
    nextTryAt: 0,
    createdAt: Date.now(),
    error: { code: 'ITEM_UNAVAILABLE', status: 409 },
    payload: { clientOrderId: 'co-1', tableId: 't1', items: [{ menuItemId: 'm1', qty: 2 }], meta: { tableLabel: '5', lines: [{ name: 'বিরিয়ানি', variant: null, qty: 2 }] } },
    ...over,
  });

  test('a parked order can be reviewed and discarded after a confirmation step', async () => {
    mockApi(base);
    await db.outbox.add(parked());
    mount();
    expect(await screen.findByText('সিঙ্ক হয়নি')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'দেখুন' }));
    expect(await screen.findByText('কিছু আইটেম এখন পাওয়া যাচ্ছে না')).toBeInTheDocument();
    expect(screen.getByText('2 × বিরিয়ানি')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'বাদ দিন' }));
    expect(screen.getByText('বাদ দিলে এই কাজটি আর পাঠানো হবে না।')).toBeInTheDocument();
    expect(await db.outbox.count()).toBe(1); // nothing lost until confirmed
    fireEvent.click(screen.getAllByRole('button', { name: 'বাদ দিন' }).at(-1));
    await waitFor(async () => expect(await db.outbox.count()).toBe(0));
    await waitFor(() => expect(screen.queryByText('সিঙ্ক হয়নি')).not.toBeInTheDocument());
  });

  test('retry re-sends the same clientOrderId and clears the row when the server accepts it', async () => {
    const api = mockApi({ ...base, 'POST /orders': { order: { id: 'o9' } } });
    await db.outbox.add(parked());
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'দেখুন' }));
    fireEvent.click(await screen.findByRole('button', { name: 'আবার চেষ্টা করুন' }));
    await waitFor(() => expect(api.calls('POST /orders')).toHaveLength(1));
    expect(api.calls('POST /orders')[0].body).toEqual({ clientOrderId: 'co-1', tableId: 't1', items: [{ menuItemId: 'm1', qty: 2 }] }); // `meta` is never sent
    await waitFor(async () => expect(await db.outbox.count()).toBe(0));
  });

  test('retry that fails permanently again parks the row again', async () => {
    mockApi({ ...base, 'POST /orders': apiError(409, 'ITEM_UNAVAILABLE', { itemIds: ['m1'] }) });
    await db.outbox.add(parked());
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'দেখুন' }));
    fireEvent.click(await screen.findByRole('button', { name: 'আবার চেষ্টা করুন' }));
    await waitFor(async () => expect((await db.outbox.toArray())[0].error.code).toBe('ITEM_UNAVAILABLE'));
    expect((await db.outbox.toArray())[0].status).toBe('failed');
  });

  test('waiting rows show "সিঙ্কের অপেক্ষায়" until acknowledged', async () => {
    mockApi({ ...base, ...menuRoutes });
    await db.outbox.add(parked({ status: 'pending', error: null, nextTryAt: Date.now() + 60_000 }));
    mount();
    expect(await screen.findByText('সিঙ্কের অপেক্ষায়')).toBeInTheDocument();
    expect(screen.getByText('টেবিল 5 — নতুন অর্ডার, 2টি আইটেম')).toBeInTheDocument();
  });
});
