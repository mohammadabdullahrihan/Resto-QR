import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../src/i18n/index.js';
import SocketStrip from '../src/components/SocketStrip.jsx';
import { ToastViewport } from '../src/components/ui/index.js';
import KitchenHome from '../src/features/kitchen/KitchenHome.jsx';
import { queryClient } from '../src/lib/queryClient.js';
import { getSocket } from '../src/lib/socket.js';
import { useStaffSocket } from '../src/lib/staffSocket.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useSocketStore } from '../src/stores/socketStore.js';
import { BASE, QR, SLUG, TOKEN, customerOrder, entryBody, renderCustomer, resetCustomer } from './customerHarness.jsx';
import { apiError, mockApi } from './helpers/render.jsx';
import { setOnline } from './waiterFixtures.js';

// P4-12: realtime is only a hint (docs/04 §6). These tests drive the REAL socket modules (lib/socket.js, staffSocket.js,
// customer liveOrder.js, SocketStrip, the kitchen board) over a fake socket.io client: no network is opened.

const world = vi.hoisted(() => ({ sockets: [], reachable: true, accepts: () => true }));
vi.mock('socket.io-client', async () => {
  const { EventEmitter } = await import('node:events');
  class FakeSocket extends EventEmitter {
    constructor(opts) {
      super();
      this.opts = opts;
      this.connected = false;
      this.handshakes = []; // the token sent in every handshake, in order
      this.active = false; // like socket.io: true while it is trying / will auto-reconnect, false after the server ended it
    }
    connect() {
      if (this.connected) return this;
      this.active = true;
      const authenticate = typeof this.opts.auth === 'function' ? this.opts.auth : (cb) => cb(this.opts.auth);
      authenticate((auth) => {
        this.handshakes.push(auth?.token);
        Promise.resolve().then(() => {
          if (!world.reachable) this.emit('connect_error', new Error('xhr poll error'));
          else if (!world.accepts(auth?.token)) {
            this.active = false; // a rejected handshake is not retried by socket.io
            this.emit('connect_error', new Error('UNAUTHORIZED'));
          }
          else {
            this.connected = true;
            this.emit('connect');
          }
        });
      });
      return this;
    }
    disconnect() {
      this.active = false;
      if (this.connected) {
        this.connected = false;
        this.emit('disconnect', 'io client disconnect');
      }
      return this;
    }
    /** The connection breaks (or the server hangs up). */
    drop(reason) {
      this.connected = false;
      this.active = reason !== 'io server disconnect';
      this.emit('disconnect', reason);
    }
  }
  return {
    io: (_url, opts = {}) => {
      const s = new FakeSocket(opts);
      world.sockets.push(s);
      if (opts.autoConnect !== false) s.connect();
      return s;
    },
  };
});

const user = { id: 'u1', role: 'kitchen', name: 'K' };
const signIn = (accessToken) => useAuthStore.setState({ user, accessToken, status: 'authenticated', limited: null });
const live = () => waitFor(() => expect(useSocketStore.getState().status).toBe('live'));
const down = () => waitFor(() => expect(useSocketStore.getState().status).toBe('down'));
const refreshRoute = (tokens, valid) => ({
  'POST /auth/refresh': () => {
    const next = tokens.shift();
    valid.add(next);
    return { accessToken: next, user };
  },
});

beforeEach(() => {
  world.sockets.length = 0;
  world.reachable = true;
  world.accepts = () => true;
  const staff = getSocket(); // the singleton survives between tests: reset its state
  staff.removeAllListeners();
  staff.connected = false;
  staff.handshakes.length = 0;
  setOnline(true);
  queryClient.clear();
  useSocketStore.setState({ status: 'idle' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  setOnline(true);
  queryClient.clear();
  useAuthStore.getState().clear();
  useSocketStore.setState({ status: 'idle' });
});

describe('P4-12 staff socket: reconnect with the access token expiring in between', () => {
  test('the server ends the socket at token expiry: the session is refreshed and the NEW handshake carries the new token', async () => {
    const valid = new Set(['tok-1']);
    world.accepts = (t) => valid.has(t);
    const net = mockApi(refreshRoute(['tok-2'], valid));
    signIn('tok-1');
    const socket = getSocket();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    renderHook(() => useStaffSocket());
    await live();
    expect(socket.handshakes).toEqual(['tok-1']);

    valid.delete('tok-1'); // ~15 min later
    await act(async () => socket.drop('io server disconnect'));
    await waitFor(() => expect(socket.handshakes).toEqual(['tok-1', 'tok-2']));
    await live();
    expect(useAuthStore.getState().accessToken).toBe('tok-2');
    expect(net.calls('POST /auth/refresh')).toHaveLength(1);
    expect(invalidate.mock.calls.filter((c) => c.length === 0)).toHaveLength(2); // a full backfill on each connect
  });

  test('a network drop while the token expires: the automatic retry is rejected, the session is refreshed once, the next handshake works', async () => {
    const valid = new Set(['tok-1']);
    world.accepts = (t) => valid.has(t);
    const net = mockApi(refreshRoute(['tok-2'], valid));
    signIn('tok-1');
    const socket = getSocket();
    renderHook(() => useStaffSocket());
    await live();

    await act(async () => socket.drop('transport close'));
    expect(useSocketStore.getState().status).toBe('down');
    valid.delete('tok-1');
    await act(async () => socket.connect()); // socket.io's own reconnect attempt, still carrying the old token
    await live();
    expect(socket.handshakes).toEqual(['tok-1', 'tok-1', 'tok-2']);
    expect(net.calls('POST /auth/refresh')).toHaveLength(1);
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  test('every reconnect reads the token at that moment (never one captured when the socket was created)', async () => {
    signIn('tok-1');
    const socket = getSocket();
    renderHook(() => useStaffSocket());
    await live();
    signIn('tok-9'); // refreshed elsewhere (an API call)
    await act(async () => socket.drop('transport close'));
    await act(async () => socket.connect());
    await live();
    expect(socket.handshakes).toEqual(['tok-1', 'tok-9']);
  });

  test('refresh refused (session revoked): signed out, no reconnect loop', async () => {
    const valid = new Set(['tok-1']);
    world.accepts = (t) => valid.has(t);
    const net = mockApi({ 'POST /auth/refresh': apiError(401, 'UNAUTHORIZED') });
    signIn('tok-1');
    const socket = getSocket();
    renderHook(() => useStaffSocket());
    await live();
    valid.delete('tok-1');
    await act(async () => socket.drop('io server disconnect'));
    await waitFor(() => expect(useAuthStore.getState().status).toBe('anonymous'));
    expect(net.calls('POST /auth/refresh')).toHaveLength(1);
    expect(socket.handshakes).toEqual(['tok-1']); // it did not try again with the dead token
  });

  test('refresh fails because the device is offline: the session is kept, and the socket recovers with the new token when the network is back', async () => {
    const valid = new Set(['tok-1']);
    world.accepts = (t) => valid.has(t);
    let refreshes = 0;
    const net = mockApi({
      'POST /auth/refresh': () => {
        refreshes += 1;
        if (refreshes === 1) throw new TypeError('Failed to fetch');
        valid.add('tok-2');
        return { accessToken: 'tok-2', user };
      },
    });
    signIn('tok-1');
    const socket = getSocket();
    renderHook(() => useStaffSocket());
    await live();

    valid.delete('tok-1');
    await act(async () => socket.drop('io server disconnect'));
    await waitFor(() => expect(refreshes).toBe(1));
    expect(useAuthStore.getState().status).toBe('authenticated'); // a network failure is not "session over"
    expect(useSocketStore.getState().status).toBe('down');

    await act(async () => window.dispatchEvent(new Event('online')));
    await live();
    expect(socket.handshakes.at(-1)).toBe('tok-2');
    expect(net.calls('POST /auth/refresh')).toHaveLength(2);
  });

  test('the token is rejected while the refresh cannot reach the server: when the network returns it refreshes again instead of signing out', async () => {
    const valid = new Set(['tok-1']);
    world.accepts = (t) => valid.has(t);
    let refreshes = 0;
    mockApi({
      'POST /auth/refresh': () => {
        refreshes += 1;
        if (refreshes === 1) throw new TypeError('Failed to fetch');
        valid.add('tok-2');
        return { accessToken: 'tok-2', user };
      },
      'POST /auth/logout': [204, undefined],
    });
    valid.clear(); // the token the device holds is already expired when it connects
    signIn('tok-1');
    const socket = getSocket();
    renderHook(() => useStaffSocket());
    await waitFor(() => expect(refreshes).toBe(1)); // connect_error UNAUTHORIZED -> refresh -> network error
    expect(useAuthStore.getState().status).toBe('authenticated');

    await act(async () => window.dispatchEvent(new Event('online')));
    await live();
    expect(useAuthStore.getState().status).toBe('authenticated');
    expect(socket.handshakes.at(-1)).toBe('tok-2');
    expect(refreshes).toBe(2);
  });
});

// ---- the kitchen board on the real socket modules -----------------------------------------------

const ticket = (id, no, status = 'confirmed') => ({
  id,
  orderNo: no,
  tableId: 't1',
  tableLabel: 'T1',
  status,
  items: [{ id: `${id}-i1`, name: 'বিরিয়ানি', variant: 'হাফ', qty: 1, note: null, status: 'pending' }],
  tableNote: null,
  placedAt: new Date(Date.now() - 120_000).toISOString(),
  confirmedAt: new Date(Date.now() - 120_000).toISOString(),
  preparingAt: null,
  readyAt: null,
});

function KitchenWithLiveLink() {
  useStaffSocket(); // StaffLayout mounts exactly these two around every staff screen
  return (
    <>
      <SocketStrip />
      <KitchenHome />
    </>
  );
}
const renderKitchen = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <KitchenWithLiveLink />
        <ToastViewport />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const articles = () => screen.queryAllByRole('article');
const strip = () => screen.queryByText(i18n.t('live.down', { seconds: 10 }));

describe('P4-12 kitchen: socket down strip and backfill', () => {
  test('the strip shows while the live link is down and hides on reconnect, which refetches the board; no ticket is duplicated', async () => {
    let server = [ticket('o1', 11)];
    const net = mockApi({ 'GET /kitchen/orders': () => ({ items: server, nextCursor: null }) });
    signIn('tok-1');
    const socket = getSocket();
    renderKitchen();
    await live();
    expect(await screen.findByRole('article', { name: /#11/ })).toBeInTheDocument();
    expect(strip()).not.toBeInTheDocument();
    const loads = () => net.calls('GET /kitchen/orders').length;
    const before = loads();

    // the connection breaks; order 12 is confirmed while the kitchen cannot hear it
    await act(async () => socket.drop('transport close'));
    expect(await screen.findByText(i18n.t('live.down', { seconds: 10 }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t('live.down', { seconds: 10 })).closest('[role="status"]')).toBeInTheDocument(); // announced politely, not as an alert
    server = [ticket('o1', 11), ticket('o2', 12)];
    expect(articles()).toHaveLength(1); // not yet visible, the strip says why

    // back: the strip goes away and the board catches up
    await act(async () => socket.connect());
    await live();
    await waitFor(() => expect(strip()).not.toBeInTheDocument());
    expect(await screen.findByRole('article', { name: /#12/ })).toBeInTheDocument();
    expect(loads()).toBeGreaterThan(before);
    expect(articles()).toHaveLength(2);
    expect(screen.getAllByRole('article', { name: /#11/ })).toHaveLength(1); // the ticket already on screen is merged, not added again

    // the same order arrives again as a live event (it was in the backfill too): still one ticket each
    const afterBackfill = loads();
    await act(async () => socket.emit('order:confirmed', { id: 'o2', orderNo: 12, tableLabel: 'T1', items: [] }));
    await waitFor(() => expect(loads()).toBeGreaterThan(afterBackfill));
    expect(articles()).toHaveLength(2);
    expect(screen.getAllByRole('article', { name: /#12/ })).toHaveLength(1);
  });

  test('an order that finished while the link was down disappears after the backfill (the server list replaces, it does not accumulate)', async () => {
    let server = [ticket('o1', 11), ticket('o2', 12)];
    mockApi({ 'GET /kitchen/orders': () => ({ items: server, nextCursor: null }) });
    signIn('tok-1');
    const socket = getSocket();
    renderKitchen();
    await live();
    await waitFor(() => expect(articles()).toHaveLength(2));
    await act(async () => socket.drop('transport close'));
    server = [ticket('o2', 12)]; // o1 was served meanwhile
    await act(async () => socket.connect());
    await waitFor(() => expect(articles()).toHaveLength(1));
    expect(screen.getByRole('article', { name: /#12/ })).toBeInTheDocument();
  });

  test('a failed first connect shows the strip; the strip stays away while the whole device is offline (the offline badge speaks then)', async () => {
    mockApi({ 'GET /kitchen/orders': { items: [], nextCursor: null } });
    world.reachable = false;
    signIn('tok-1');
    renderKitchen();
    await down();
    expect(await screen.findByText(i18n.t('live.down', { seconds: 10 }))).toBeInTheDocument();

    await act(async () => {
      setOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    await waitFor(() => expect(strip()).not.toBeInTheDocument());
    await act(async () => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByText(i18n.t('live.down', { seconds: 10 }))).toBeInTheDocument();
  });
});

// ---- the customer's order tracking on the real liveOrder.js -------------------------------------------

describe('P4-12 customer tracking: polling fallback', () => {
  const ENTRY = 'GET /public/r/:slug/t/:qr';
  const ORDER = 'GET /public/orders/:id';
  const STALE = 'লাইভ আপডেট বন্ধ, রিফ্রেশ হচ্ছে';
  const customerSocket = () => world.sockets.find((s) => typeof s.opts.auth === 'object');

  beforeEach(() => {
    resetCustomer();
    sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  });

  const fetches = (net) => net.calls(ORDER).length;
  const tick = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));

  test('cannot connect: it polls every 10 s; when the socket connects it catches up once and stops polling; when it drops, polling resumes', async () => {
    world.reachable = false;
    let status = 'placed';
    const net = mockApi({ [ENTRY]: entryBody({ sessionToken: null }), [ORDER]: () => ({ order: customerOrder({ status }) }) });
    renderCustomer(`${BASE}/order/o1`);
    await screen.findByText('ওয়েটার যাচাই করছেন');
    expect(await screen.findByText(STALE)).toBeInTheDocument(); // down: the customer is told, and the page refreshes by itself
    expect(customerSocket().handshakes).toEqual([TOKEN]); // the table token is the handshake credential

    const first = fetches(net);
    await tick(10_500);
    await waitFor(() => expect(fetches(net)).toBe(first + 1));
    status = 'confirmed';
    await tick(10_000);
    expect(await screen.findByText('রান্নাঘরে পাঠানো হয়েছে', { selector: 'p' })).toBeInTheDocument(); // the poll delivered the change
    expect(fetches(net)).toBe(first + 2);

    // the connection comes back (socket.io's retry): one catch-up fetch, no more polling
    world.reachable = true;
    await act(async () => customerSocket().connect());
    await waitFor(() => expect(screen.queryByText(STALE)).not.toBeInTheDocument());
    await waitFor(() => expect(fetches(net)).toBe(first + 3)); // the "just (re)connected" catch-up
    await tick(35_000);
    expect(fetches(net)).toBe(first + 3);

    // dropped again: the banner and the polling are back
    status = 'preparing';
    await act(async () => customerSocket().drop('transport close'));
    expect(await screen.findByText(STALE)).toBeInTheDocument();
    await tick(10_500);
    expect(await screen.findByText('রান্না চলছে', { selector: 'p' })).toBeInTheDocument();
    expect(fetches(net)).toBeGreaterThan(first + 3);
  });

  test('live events refetch only this order; another order\'s event is ignored', async () => {
    let status = 'placed';
    const net = mockApi({ [ENTRY]: entryBody({ sessionToken: null }), [ORDER]: () => ({ order: customerOrder({ status }) }) });
    renderCustomer(`${BASE}/order/o1`);
    await screen.findByText('ওয়েটার যাচাই করছেন');
    await waitFor(() => expect(customerSocket()?.connected).toBe(true));
    await waitFor(() => expect(screen.queryByText(STALE)).not.toBeInTheDocument());
    await tick(100);
    const base = fetches(net);

    await act(async () => customerSocket().emit('order:status', { id: 'someone-elses', status: 'ready' }));
    await tick(200);
    expect(fetches(net)).toBe(base);

    status = 'confirmed';
    await act(async () => customerSocket().emit('order:confirmed', { id: 'o1', status: 'confirmed' }));
    expect(await screen.findByText('রান্নাঘরে পাঠানো হয়েছে', { selector: 'p' })).toBeInTheDocument();
    expect(fetches(net)).toBe(base + 1);
  });
});
