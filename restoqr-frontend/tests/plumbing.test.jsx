import { EventEmitter } from 'node:events';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import '../src/i18n/index.js';
import i18n from '../src/i18n/index.js';
import { ApiError, api } from '../src/lib/api.js';
import { errorCode, errorMessage, fieldErrors, isNetworkError } from '../src/lib/errors.js';
import { addDays, dhakaDate, elapsedSeconds, formatTime, mmss } from '../src/lib/format.js';
import { forceTheme, getThemePref, initTheme, resolveTheme, setThemePref } from '../src/lib/theme.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useToastStore } from '../src/components/ui/index.js';
import RequireRole from '../src/features/auth/RequireRole.jsx';
import ErrorBoundary from '../src/components/ErrorBoundary.jsx';
import { queryClient } from '../src/lib/queryClient.js';

const t = i18n.t.bind(i18n);

describe('error mapping (docs/02 §2.5)', () => {
  test('every server code that has a UX row has a Bangla and an English message', () => {
    for (const code of ['VALIDATION_ERROR', 'INVALID_CREDENTIALS', 'ORDER_STATE_INVALID', 'OVER_REFUND', 'SELF_APPROVAL', 'ITEM_UNAVAILABLE', 'PIN_LOCKED', 'TABLE_TOKEN_INVALID', 'NETWORK']) {
      expect(errorMessage(t, new ApiError(400, code, 'x'))).not.toBe(t('errors.default'));
    }
  });

  test('unknown codes and non-API errors fall back to the generic message, never the raw code', () => {
    expect(errorMessage(t, new ApiError(500, 'SOMETHING_NEW', 'boom'))).toBe(t('errors.default'));
    expect(errorMessage(t, new Error('x'))).toBe(t('errors.default'));
    expect(errorMessage(t, null)).toBe(t('errors.default'));
    expect(errorCode(new ApiError(0, 'NETWORK', ''))).toBe('NETWORK');
    expect(isNetworkError(new ApiError(0, 'NETWORK', ''))).toBe(true);
    expect(isNetworkError(new ApiError(400, 'X', ''))).toBe(false);
  });

  test('field errors come from validation details only', () => {
    const e = new ApiError(400, 'VALIDATION_ERROR', 'x', [{ path: 'price', message: 'too low' }, { message: 'no path' }]);
    expect(fieldErrors(e)).toEqual({ price: 'too low' });
    expect(fieldErrors(new ApiError(409, 'DUPLICATE', 'x', [{ path: 'a', message: 'b' }]))).toEqual({});
  });
});

describe('formatting (Dhaka, Western digits)', () => {
  test('mmss and elapsed', () => {
    expect(mmss(0)).toBe('00:00');
    expect(mmss(125)).toBe('02:05');
    expect(mmss(3725)).toBe('1:02:05');
    expect(mmss(-5)).toBe('00:00');
    expect(elapsedSeconds('2026-01-01T00:00:00Z', Date.parse('2026-01-01T00:02:05Z'))).toBe(125);
    expect(elapsedSeconds('2026-01-01T00:10:00Z', Date.parse('2026-01-01T00:00:00Z'))).toBe(0);
  });

  test('the Dhaka day rolls over at Dhaka midnight (UTC+6), not UTC', () => {
    expect(dhakaDate(Date.parse('2026-03-01T17:59:59Z'))).toBe('2026-03-01');
    expect(dhakaDate(Date.parse('2026-03-01T18:00:00Z'))).toBe('2026-03-02');
    expect(formatTime('2026-03-01T18:30:00Z')).toBe('00:30');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('theme', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  test('a stored preference wins, system is the default, and a surface can pin dark and release it', () => {
    expect(getThemePref()).toBe('system');
    setThemePref('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    setThemePref('light');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    const release = forceTheme('dark'); // the kitchen board
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(resolveTheme()).toBe('dark');
    release();
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    setThemePref('nonsense');
    expect(getThemePref()).toBe('light');
    initTheme();
  });

  test('a guest page (/r/...) with no saved choice is light even when the phone is dark; a saved choice still wins; staff pages follow the system', () => {
    const real = window.matchMedia;
    window.matchMedia = (q) => ({ matches: q.includes('dark'), addEventListener() {}, removeEventListener() {} }); // the phone is in dark mode
    try {
      window.history.pushState({}, '', '/r/padmapar/t/abc');
      expect(getThemePref()).toBe('light');
      expect(resolveTheme()).toBe('light');
      setThemePref('dark');
      expect(resolveTheme()).toBe('dark');
      localStorage.clear();
      window.history.pushState({}, '', '/staff/waiter');
      expect(getThemePref()).toBe('system');
      expect(resolveTheme()).toBe('dark');
    } finally {
      window.matchMedia = real;
      window.history.pushState({}, '', '/');
    }
  });
});

describe('api: offline and expired sessions', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    useToastStore.getState().clear();
    useAuthStore.getState().clear();
  });
  const signIn = () => useAuthStore.setState({ user: { id: '1', role: 'waiter', name: 'W' }, accessToken: 'old', status: 'authenticated' });
  const json = (status, body) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

  test('a failed fetch is a NETWORK error', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(api('/orders')).rejects.toMatchObject({ code: 'NETWORK', status: 0 });
  });

  test('401 then a refresh that fails on the network: the user stays signed in, offline, nothing invented', async () => {
    signIn();
    globalThis.fetch = vi.fn((url) => (String(url).includes('/auth/refresh') ? Promise.reject(new TypeError('offline')) : json(401, { error: { code: 'TOKEN_INVALID', message: 'x' } })));
    await expect(api('/orders')).rejects.toMatchObject({ code: 'NETWORK' });
    expect(useAuthStore.getState().status).toBe('authenticated_offline');
    expect(useAuthStore.getState().user).not.toBeNull();
    expect(useAuthStore.getState().accessToken).toBe('old'); // unchanged
  });

  test('401 then a refresh the server refuses: signed out with the "session ended" toast', async () => {
    signIn();
    globalThis.fetch = vi.fn((url) => (String(url).includes('/auth/refresh') ? json(401, { error: { code: 'REFRESH_REUSED', message: 'x' } }) : json(401, { error: { code: 'TOKEN_INVALID', message: 'x' } })));
    await expect(api('/orders')).rejects.toBeDefined();
    expect(useAuthStore.getState().status).toBe('anonymous');
    expect(useToastStore.getState().toasts.map((x) => x.message)).toContain(t('app.sessionEnded'));
  });

  test('401 then a successful refresh retries once with the new token', async () => {
    signIn();
    const calls = [];
    globalThis.fetch = vi.fn((url, init) => {
      calls.push([String(url), init.headers.Authorization]);
      if (String(url).includes('/auth/refresh')) return json(200, { accessToken: 'new', user: { id: '1', role: 'waiter', name: 'W' } });
      return calls.filter(([u]) => u.includes('/orders')).length === 1 ? json(401, { error: { code: 'TOKEN_INVALID', message: 'x' } }) : json(200, { items: [] });
    });
    await expect(api('/orders')).resolves.toEqual({ items: [] });
    expect(calls.at(-1)).toEqual([expect.stringContaining('/orders'), 'Bearer new']);
  });

  test('a limited-session error marks the session as limited', async () => {
    signIn();
    globalThis.fetch = vi.fn(() => json(403, { error: { code: 'PASSWORD_CHANGE_REQUIRED', message: 'x' } }));
    await expect(api('/orders')).rejects.toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
    expect(useAuthStore.getState().limited).toBe('password');
    globalThis.fetch = vi.fn(() => json(403, { error: { code: 'TWO_FACTOR_SETUP_REQUIRED', message: 'x' } }));
    await expect(api('/super/restaurants')).rejects.toBeDefined();
    expect(useAuthStore.getState().limited).toBe('2fa');
  });
});

describe('RequireRole', () => {
  const at = (roles) => {
    const router = createMemoryRouter(
      [
        { path: '/login', element: <p>login page</p> },
        { path: '/change-password', element: <p>change password page</p> },
        { path: '/2fa', element: <p>2fa page</p> },
        { path: '/staff/waiter', element: <p>waiter home</p> },
        { path: '/admin', element: <RequireRole roles={roles}><p>secret admin</p></RequireRole> },
      ],
      { initialEntries: ['/admin'] },
    );
    render(<RouterProvider router={router} />);
  };
  afterEach(() => useAuthStore.getState().clear());

  test('an offline-but-signed-in user keeps their screen', () => {
    useAuthStore.setState({ user: { id: '1', role: 'owner', name: 'O' }, status: 'authenticated_offline', limited: null });
    at(['owner']);
    expect(screen.getByText('secret admin')).toBeInTheDocument();
  });

  test('a limited session is sent to the screen that resolves it, whatever it asked for', () => {
    useAuthStore.setState({ user: { id: '1', role: 'owner', name: 'O' }, status: 'authenticated', limited: 'password' });
    at(['owner']);
    expect(screen.getByText('change password page')).toBeInTheDocument();
  });

  test('a superadmin without 2FA goes to the 2FA screen', () => {
    useAuthStore.setState({ user: { id: '1', role: 'superadmin', name: 'S' }, status: 'authenticated', limited: '2fa' });
    at(['superadmin']);
    expect(screen.getByText('2fa page')).toBeInTheDocument();
  });
});

describe('ErrorBoundary', () => {
  test('a render crash shows the recovery card instead of a blank page', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Bomb = () => {
      throw new Error('boom');
    };
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(t('app.crashTitle'));
    expect(screen.getByRole('button', { name: t('app.reload') })).toBeInTheDocument();
    spy.mockRestore();
  });
});

// ---- staff socket lifecycle (the socket itself is faked) ---------------------------------------
const fake = new EventEmitter();
fake.connect = vi.fn();
vi.mock('../src/lib/socket.js', () => ({
  getSocket: () => fake,
  connectSocket: () => {
    fake.connect();
    return fake;
  },
  disconnectSocket: vi.fn(),
}));
const refreshSession = vi.fn();
vi.mock('../src/lib/api.js', async (orig) => ({ ...(await orig()), refreshSession: (...a) => refreshSession(...a) }));
const logout = vi.fn();
vi.mock('../src/lib/auth.js', async (orig) => ({ ...(await orig()), logout: (...a) => logout(...a) }));

describe('staff socket', () => {
  let useStaffSocket;
  beforeAll(async () => {
    ({ useStaffSocket } = await import('../src/lib/staffSocket.js'));
  });
  beforeEach(() => {
    fake.removeAllListeners();
    fake.connect.mockClear();
    refreshSession.mockReset().mockResolvedValue({});
    logout.mockReset().mockResolvedValue();
    useAuthStore.setState({ user: { id: '1', role: 'waiter', name: 'W' }, accessToken: 't', status: 'authenticated', limited: null });
  });
  afterEach(() => useAuthStore.getState().clear());

  test('connects, and on (re)connect refetches every list (the backfill)', () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    renderHook(() => useStaffSocket());
    expect(fake.connect).toHaveBeenCalled();
    act(() => fake.emit('connect'));
    expect(spy).toHaveBeenCalledWith(); // everything
    spy.mockRestore();
  });

  test('an order event invalidates just the lists it affects', () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries');
    renderHook(() => useStaffSocket());
    act(() => fake.emit('order:new'));
    expect(spy.mock.calls.map(([arg]) => arg.queryKey[0]).sort()).toEqual(['kitchen', 'orders', 'sessions']);
    spy.mockClear();
    act(() => fake.emit('call:new'));
    expect(spy.mock.calls.map(([arg]) => arg.queryKey[0])).toEqual(['calls']);
    spy.mockRestore();
  });

  test('UNAUTHORIZED refreshes the session once and reconnects; a second one signs out', async () => {
    renderHook(() => useStaffSocket());
    await act(async () => fake.emit('connect_error', new Error('UNAUTHORIZED')));
    await waitFor(() => expect(refreshSession).toHaveBeenCalledTimes(1));
    expect(fake.connect).toHaveBeenCalledTimes(2);
    await act(async () => fake.emit('connect_error', new Error('UNAUTHORIZED')));
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  test('does not connect for a limited session or when signed out', () => {
    useAuthStore.setState({ limited: 'password' });
    renderHook(() => useStaffSocket());
    expect(fake.connect).not.toHaveBeenCalled();
  });
});

describe('api(): which 401s refresh the session', () => {
  test('a wrong approver PIN (401 INVALID_CREDENTIALS) is not retried and does not end the session', async () => {
    const { api } = await import('../src/lib/api.js');
    const { useAuthStore } = await import('../src/stores/authStore.js');
    useAuthStore.setState({ status: 'authenticated', accessToken: 'tok' });
    const calls = [];
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ error: { code: 'INVALID_CREDENTIALS', message: 'x' } }), { status: 401 });
    }));
    await expect(api('/refunds/r1/approve', { method: 'PATCH', body: {} })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(calls).toHaveLength(1); // one attempt only: no refresh, no resend
    expect(useAuthStore.getState().status).toBe('authenticated');
    vi.unstubAllGlobals();
  });
});
