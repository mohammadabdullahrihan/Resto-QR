import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { mockApi, renderScreen } from './helpers/render.jsx';
import { makeSocket, order, tables } from './waiterFixtures.js';

const socket = vi.hoisted(() => ({ current: null, connectSocket: null }));
vi.mock('../src/lib/socket.js', () => ({
  getSocket: () => socket.current,
  connectSocket: (...a) => socket.connectSocket(...a),
  disconnectSocket: () => {},
}));

import i18n from '../src/i18n/index.js';
import SocketStrip from '../src/components/SocketStrip.jsx';
import WaiterLayout from '../src/features/waiter/WaiterLayout.jsx';
import { LIVE_POLL_MS, realtimeOff, useNewItems } from '../src/lib/livePoll.js';
import { queryClient } from '../src/lib/queryClient.js';
import { useStaffSocket } from '../src/lib/staffSocket.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useSocketStore } from '../src/stores/socketStore.js';

vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => {
  socket.current = makeSocket();
  socket.connectSocket = vi.fn(() => socket.current);
  useSocketStore.setState({ status: 'idle' });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  useSocketStore.setState({ status: 'idle' });
});

describe('a build without a socket (VITE_REALTIME=off, 06 D104)', () => {
  test('the flag is read from the build environment', () => {
    expect(realtimeOff()).toBe(false);
    vi.stubEnv('VITE_REALTIME', 'off');
    expect(realtimeOff()).toBe(true);
  });

  test('a signed-in staff screen never opens a socket: the status is "polling", and it goes idle on sign-out', () => {
    vi.stubEnv('VITE_REALTIME', 'off');
    useAuthStore.setState({ user: { id: 'u1', name: 'T', role: 'waiter' }, accessToken: 'tok', status: 'authenticated', limited: null });
    const { unmount } = renderHook(() => useStaffSocket());
    expect(useSocketStore.getState().status).toBe('polling');
    expect(socket.connectSocket).not.toHaveBeenCalled();
    unmount();
    expect(useSocketStore.getState().status).toBe('idle');
  });

  test('with a socket build the same hook still connects (the switch changes nothing by default)', () => {
    useAuthStore.setState({ user: { id: 'u1', name: 'T', role: 'waiter' }, accessToken: 'tok', status: 'authenticated', limited: null });
    renderHook(() => useStaffSocket());
    expect(socket.connectSocket).toHaveBeenCalled();
    expect(useSocketStore.getState().status).toBe('connecting');
  });
});

describe('useNewItems', () => {
  const run = (initial, active = true) => {
    const onNew = vi.fn();
    const hook = renderHook(({ items, on }) => useNewItems(items, { active: on, onNew }), { initialProps: { items: initial, on: active } });
    return { onNew, ...hook };
  };

  test('the first list is only the baseline; a later id calls once; the same list again does not', () => {
    const { onNew, rerender } = run([{ id: 'a' }]);
    expect(onNew).not.toHaveBeenCalled();
    rerender({ items: [{ id: 'a' }, { id: 'b' }], on: true });
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(onNew).toHaveBeenCalledWith({ id: 'b' });
    rerender({ items: [{ id: 'a' }, { id: 'b' }], on: true });
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  test('stays silent while not active (the socket event rings instead) but still learns the ids', () => {
    const { onNew, rerender } = run([{ id: 'a' }], false);
    rerender({ items: [{ id: 'a' }, { id: 'b' }], on: false });
    rerender({ items: [{ id: 'a' }, { id: 'b' }], on: true });
    expect(onNew).not.toHaveBeenCalled();
  });

  test('no list yet (still loading) is ignored', () => {
    const { onNew, rerender } = run(undefined);
    rerender({ items: [{ id: 'a' }], on: true });
    expect(onNew).not.toHaveBeenCalled();
  });
});

describe('the strip', () => {
  test('polling: says how often, how old the data is, and refresh reloads every list', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue();
    render(<SocketStrip />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    act(() => useSocketStore.setState({ status: 'polling' }));
    expect(screen.getByText(i18n.t('live.polling', { seconds: LIVE_POLL_MS / 1000 }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('live.updatedSec', { count: 0 }))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: i18n.t('live.refresh') }));
    expect(spy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('button', { name: i18n.t('live.refresh') })).not.toHaveAttribute('aria-busy'));
    spy.mockRestore();
  });

  test('down: the warning wording, with the refresh button too', () => {
    render(<SocketStrip />);
    act(() => useSocketStore.setState({ status: 'down' }));
    expect(screen.getByText(i18n.t('live.down', { seconds: 10 }))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: i18n.t('live.refresh') })).toBeInTheDocument();
  });
});

describe('waiter alerts from polling', () => {
  test('an order that appears in a poll gives the new-order toast; the first load does not', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    useSocketStore.setState({ status: 'polling' });
    let n = 0;
    mockApi({
      'GET /tables': { items: tables },
      'GET /calls': { items: [] },
      'GET /orders': () => ({ items: ++n === 1 ? [order({ id: 'o1', tableId: 't1' })] : [order({ id: 'o1', tableId: 't1' }), order({ id: 'o2', orderNo: 2, tableId: 't2' })] }),
    });
    renderScreen(<WaiterLayout />, { user: { role: 'waiter' } });
    await waitFor(() => expect(n).toBeGreaterThanOrEqual(1));
    expect(screen.queryByText(i18n.t('waiter.alerts.newOrder', { table: tables[0].label }))).not.toBeInTheDocument(); // the order already there at load
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LIVE_POLL_MS + 1000);
    });
    expect(await screen.findByText(i18n.t('waiter.alerts.newOrder', { table: tables[1].label }))).toBeInTheDocument();
  });

  test('with a live socket the poll alerts stay silent (the socket event is the only alert)', async () => {
    useSocketStore.setState({ status: 'live' });
    let n = 0;
    mockApi({
      'GET /tables': { items: tables },
      'GET /calls': { items: [] },
      'GET /orders': () => ({ items: ++n === 1 ? [] : [order({ id: 'o2', tableId: 't2' })] }),
    });
    const { client } = renderScreen(<WaiterLayout />, { user: { role: 'waiter' } });
    await waitFor(() => expect(n).toBe(1));
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['orders'] });
    });
    await waitFor(() => expect(n).toBeGreaterThan(1));
    expect(screen.queryByText(i18n.t('waiter.alerts.newOrder', { table: tables[1].label }))).not.toBeInTheDocument();
  });
});
