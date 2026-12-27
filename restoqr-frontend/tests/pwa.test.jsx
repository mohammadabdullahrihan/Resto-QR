import fs from 'node:fs';
import path from 'node:path';
import { act, configure, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../src/i18n/index.js';
import { canInstall, dismissInstall, handleChunkLoadError, initPwa, promptInstall, usePwaStore } from '../src/lib/pwa.js';
import InstallAppButton from '../src/features/auth/InstallAppButton.jsx';
import OfflinePage from '../src/features/auth/OfflinePage.jsx';
import { safePath } from '../src/features/auth/safePath.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { useToastStore } from '../src/components/ui/index.js';

configure({ asyncUtilTimeout: 5000 });

const fakeInstallEvent = (outcome = 'accepted') => {
  const e = new Event('beforeinstallprompt', { cancelable: true });
  e.prompt = vi.fn().mockResolvedValue();
  e.userChoice = Promise.resolve({ outcome });
  return e;
};

beforeAll(() => initPwa()); // dev/test: only the install and chunk listeners, no service worker
beforeEach(() => {
  localStorage.removeItem('pwaInstallDismissedAt');
  usePwaStore.setState({ installEvent: null, installed: false, updateReady: false, dismissedAt: 0 });
  useAuthStore.setState({ user: null, accessToken: null, status: 'anonymous', limited: null });
  useToastStore.getState().clear();
});
afterEach(() => vi.restoreAllMocks());

describe('install prompt state', () => {
  test('captures beforeinstallprompt (and suppresses the browser mini-infobar), clears on appinstalled', () => {
    const e = fakeInstallEvent();
    act(() => void window.dispatchEvent(e));
    expect(e.defaultPrevented).toBe(true);
    expect(canInstall()).toBe(true);
    act(() => void window.dispatchEvent(new Event('appinstalled')));
    expect(canInstall()).toBe(false);
    expect(usePwaStore.getState().installed).toBe(true);
  });

  test('promptInstall shows the browser dialog once; an accepted install is not nagged again', async () => {
    const e = fakeInstallEvent('accepted');
    act(() => void window.dispatchEvent(e));
    await expect(promptInstall()).resolves.toBe('accepted');
    expect(e.prompt).toHaveBeenCalledTimes(1);
    await expect(promptInstall()).resolves.toBe('unavailable'); // the event is single-use
  });

  test('declining hides the hint for two weeks, then it may return', async () => {
    act(() => void window.dispatchEvent(fakeInstallEvent('dismissed')));
    await promptInstall();
    expect(localStorage.getItem('pwaInstallDismissedAt')).toBeTruthy();
    act(() => void window.dispatchEvent(fakeInstallEvent()));
    expect(canInstall()).toBe(false);
    expect(canInstall(usePwaStore.getState(), Date.now() + 15 * 86_400_000)).toBe(true);
  });

  test('"not now" remembers the choice', () => {
    act(() => void window.dispatchEvent(fakeInstallEvent()));
    dismissInstall();
    expect(canInstall()).toBe(false);
  });
});

describe('InstallAppButton (staff only)', () => {
  const staff = { id: 'u', name: 'W', role: 'waiter' };

  test('customers (no staff session) never see it, even when the browser offers install', () => {
    act(() => void window.dispatchEvent(fakeInstallEvent()));
    const { container } = render(<InstallAppButton />);
    expect(container).toBeEmptyDOMElement();
  });

  test('staff see Install and Not now only while installation is possible', async () => {
    useAuthStore.setState({ user: staff, status: 'authenticated' });
    const { container } = render(<InstallAppButton />);
    expect(container).toBeEmptyDOMElement(); // nothing offered yet
    const e = fakeInstallEvent();
    act(() => void window.dispatchEvent(e));
    fireEvent.click(await screen.findByRole('button', { name: 'অ্যাপ ইনস্টল করুন' }));
    expect(e.prompt).toHaveBeenCalled();
  });

  test('Not now hides it', async () => {
    useAuthStore.setState({ user: staff, status: 'authenticated' });
    render(<InstallAppButton />);
    act(() => void window.dispatchEvent(fakeInstallEvent()));
    fireEvent.click(await screen.findByRole('button', { name: 'এখন নয়' }));
    expect(screen.queryByRole('button', { name: 'অ্যাপ ইনস্টল করুন' })).not.toBeInTheDocument();
  });
});

describe('chunk-load recovery', () => {
  let loc;
  beforeEach(() => {
    sessionStorage.clear();
    loc = { pathname: '/staff/waiter', search: '?a=1', reload: vi.fn(), assign: vi.fn() };
    vi.stubGlobal('location', loc);
  });
  afterEach(() => vi.unstubAllGlobals());

  test('online: reloads once to pick up the new deploy, never in a loop', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const e = new Event('vite:preloadError', { cancelable: true });
    handleChunkLoadError(e);
    expect(e.defaultPrevented).toBe(true);
    expect(loc.reload).toHaveBeenCalledTimes(1);
    handleChunkLoadError(new Event('vite:preloadError'));
    expect(loc.reload).toHaveBeenCalledTimes(1);
  });

  test('offline: goes to the offline page and remembers where to return', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    handleChunkLoadError(new Event('vite:preloadError'));
    expect(loc.assign).toHaveBeenCalledWith('/offline?from=%2Fstaff%2Fwaiter%3Fa%3D1');
    expect(loc.reload).not.toHaveBeenCalled();
  });
});

describe('OfflinePage', () => {
  test('safePath only allows same-site paths', () => {
    expect(safePath('/staff/waiter')).toBe('/staff/waiter');
    for (const bad of ['//evil.example', 'https://evil.example', '/\\evil', 'javascript:alert(1)', '', null, undefined]) expect(safePath(bad)).toBe('/');
  });

  test('explains, and Retry returns to the page the user was on', () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { assign, origin: window.location.origin });
    render(
      <MemoryRouter initialEntries={['/offline?from=%2Fstaff%2Fwaiter']}>
        <OfflinePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'ইন্টারনেট নেই' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(assign).toHaveBeenCalledWith('/staff/waiter');
    vi.unstubAllGlobals();
  });
});

describe('service worker config (vite.config.js)', () => {
  const config = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '../vite.config.js'), 'utf8');

  test('the app shell is the offline fallback and /api and /socket.io are never answered with it', () => {
    expect(config).toMatch(/navigateFallback: 'index\.html'/);
    // /api and /socket.io are never answered with the shell; the sitemap and robots.txt (real files, D44) are not pages either
    expect(config).toMatch(/navigateFallbackDenylist: \[\/\^\\\/api\\\/\/, \/\^\\\/socket\\\.io\\\/\/, \/\^\\\/sitemap\\\.xml\$\/, \/\^\\\/robots\\\.txt\$\/\]/);
  });

  test('only the public QR entry is cached from the API: network-first with a short timeout, bounded, token stripped', () => {
    const rules = config.match(/urlPattern:/g) ?? [];
    expect(rules).toHaveLength(3); // the menu entry, Cloudinary images and the same-origin 3D icons (D48), nothing else
    expect(config).toMatch(/startsWith\('\/brand\/3d\/'\)/);
    expect(config).toMatch(/api\\\/v1\\\/public\\\/r\\\/\[\^\/\]\+\\\/t\\\/\[\^\/\]\+\$/);
    expect(config).toMatch(/handler: 'NetworkFirst'/);
    expect(config).toMatch(/networkTimeoutSeconds: 4/);
    expect(config).toMatch(/cacheName: 'menu-json'/);
    expect(config).toMatch(/maxEntries: 5, maxAgeSeconds: 7 \* 86400/);
    expect(config).toMatch(/delete body\.sessionToken/);
    expect(config).toMatch(/request\.method === 'GET'/);
    expect(config).not.toMatch(/\/api\/v1\/(auth|super|orders|payments|refunds|users)/);
  });

  test('updates wait for the user (prompt) so nobody is reloaded mid-order', () => {
    expect(config).toMatch(/registerType: 'prompt'/);
  });

  test('every manifest icon exists in public/', () => {
    const pub = path.join(path.dirname(new URL(import.meta.url).pathname), '../public');
    for (const src of config.matchAll(/src: '([^']+)'/g)) expect(fs.existsSync(path.join(pub, src[1]))).toBe(true);
  });
});
