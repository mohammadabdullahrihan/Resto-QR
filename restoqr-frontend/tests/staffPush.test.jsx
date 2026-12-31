import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import StaffPushToggle from '../src/components/StaffPushToggle.jsx';
import { mockApi, renderScreen } from './helpers/render.jsx';

// D96: alerts to a staff phone. The control only appears where the browser can do it and the server has keys; it asks the
// person once, then registers the phone with the server. The worker file shows what the server sends and nothing else.
const PUBLIC_KEY = 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
const SUB = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: vi.fn(async () => true) };

let manager;
let permission;
function browser({ registered = true, existing = null, perm = 'default', requested = 'granted' } = {}) {
  permission = perm;
  manager = { getSubscription: vi.fn(async () => existing), subscribe: vi.fn(async () => SUB) };
  window.PushManager = function PushManager() {};
  window.Notification = { get permission() { return permission; }, requestPermission: vi.fn(async () => { permission = requested; return requested; }) };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: vi.fn(async () => (registered ? { pushManager: manager } : undefined)) } });
}
afterEach(() => {
  delete window.PushManager;
  delete window.Notification;
  delete navigator.serviceWorker;
  SUB.unsubscribe.mockClear();
});

const show = () => renderScreen(<StaffPushToggle role="waiter" />, { user: { role: 'waiter' } });

describe('the alerts control', () => {
  test('is not there when the browser cannot do push', async () => {
    mockApi({});
    show();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('is not there when the server has no keys, or the app\'s worker is not installed', async () => {
    browser();
    mockApi({ 'GET /push/config': { publicKey: null } });
    const { unmount } = show();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();

    browser({ registered: false });
    mockApi({ 'GET /push/config': { publicKey: PUBLIC_KEY } });
    show();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test('turning on asks the browser, subscribes with the server key and registers the phone', async () => {
    browser();
    const fetch = mockApi({ 'GET /push/config': { publicKey: PUBLIC_KEY }, 'POST /push/subscribe': [201, { ok: true }] });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'ফোনে অ্যালার্ট চালু করুন' }));
    expect(await screen.findByRole('button', { name: 'ফোনে অ্যালার্ট বন্ধ করুন' })).toBeInTheDocument();
    expect(window.Notification.requestPermission).toHaveBeenCalledTimes(1);
    const options = manager.subscribe.mock.calls[0][0];
    expect(options.userVisibleOnly).toBe(true);
    expect(options.applicationServerKey).toBeInstanceOf(Uint8Array);
    expect(options.applicationServerKey).toHaveLength(65); // an uncompressed P-256 point
    expect(fetch.calls('POST /push/subscribe')[0].body).toEqual({ endpoint: SUB.endpoint, keys: { p256dh: 'p', auth: 'a' } });
    expect(screen.getByTestId('push-hint')).toHaveTextContent('চালু আছে');
  });

  test('a phone that is already registered shows "on"; turning off tells the server and the browser', async () => {
    browser({ existing: SUB, perm: 'granted' });
    const fetch = mockApi({ 'GET /push/config': { publicKey: PUBLIC_KEY }, 'DELETE /push/subscribe': { ok: true } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'ফোনে অ্যালার্ট বন্ধ করুন' }));
    expect(await screen.findByRole('button', { name: 'ফোনে অ্যালার্ট চালু করুন' })).toBeInTheDocument();
    expect(fetch.calls('DELETE /push/subscribe')[0].body).toEqual({ endpoint: SUB.endpoint });
    expect(SUB.unsubscribe).toHaveBeenCalledTimes(1);
  });

  test('blocked notifications: the button is off and the line says where to allow them', async () => {
    browser({ perm: 'denied' });
    mockApi({ 'GET /push/config': { publicKey: PUBLIC_KEY } });
    show();
    const button = await screen.findByRole('button', { name: 'ফোনে অ্যালার্ট চালু করুন' });
    expect(button).toBeDisabled();
    expect(screen.getByTestId('push-hint')).toHaveTextContent('ব্রাউজারের সেটিংস');
  });

  test('refusing the browser\'s question leaves it off and registers nothing', async () => {
    browser({ requested: 'denied' });
    const fetch = mockApi({ 'GET /push/config': { publicKey: PUBLIC_KEY } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'ফোনে অ্যালার্ট চালু করুন' }));
    await waitFor(() => expect(screen.getByTestId('push-hint')).toHaveTextContent('ব্রাউজারের সেটিংস'));
    expect(manager.subscribe).not.toHaveBeenCalled();
    expect(fetch.calls('POST /push/subscribe')).toHaveLength(0);
  });

  test('each way it can fail says its own reason (the browser\'s push service, the app\'s worker, our server) and can be tried again', async () => {
    // 1) the browser cannot reach its push service
    browser();
    mockApi({ 'GET /push/config': { publicKey: PUBLIC_KEY } });
    const first = show();
    manager.subscribe.mockRejectedValueOnce(new Error('push service error'));
    fireEvent.click(await screen.findByRole('button', { name: 'ফোনে অ্যালার্ট চালু করুন' }));
    expect(await screen.findByText(/অ্যালার্ট সার্ভিসের সাথে যুক্ত হতে পারছে না/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ফোনে অ্যালার্ট চালু করুন' })).toBeEnabled();
    first.unmount();

    // 2) the app's service worker is not installed yet
    browser({ registered: true });
    mockApi({ 'GET /push/config': { publicKey: PUBLIC_KEY } });
    const second = show();
    const button = await screen.findByRole('button', { name: 'ফোনে অ্যালার্ট চালু করুন' });
    navigator.serviceWorker.getRegistration.mockResolvedValueOnce(undefined);
    fireEvent.click(button);
    expect(await screen.findByText(/অ্যাপ এখনো প্রস্তুত হয়নি/)).toBeInTheDocument();
    second.unmount();

    // 3) our server refuses the subscription
    browser();
    mockApi({ 'GET /push/config': { publicKey: PUBLIC_KEY }, 'POST /push/subscribe': [400, { error: { code: 'VALIDATION_ERROR', message: 'x' } }] });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'ফোনে অ্যালার্ট চালু করুন' }));
    expect(await screen.findByText('অ্যালার্ট চালু করা যায়নি। আবার চেষ্টা করুন।')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ফোনে অ্যালার্ট চালু করুন' })).toBeEnabled();
  });
});

describe('public/push-sw.js', () => {
  const code = fs.readFileSync(path.resolve(__dirname, '../public/push-sw.js'), 'utf8');
  function worker({ windows = [] } = {}) {
    const listeners = {};
    const shown = [];
    const opened = [];
    const self = {
      location: { origin: 'https://app.example' },
      addEventListener: (type, fn) => (listeners[type] = fn),
      registration: { showNotification: vi.fn(async (title, options) => shown.push({ title, options })) },
      clients: { matchAll: vi.fn(async () => windows), openWindow: vi.fn(async (url) => opened.push(url)) },
    };
    new Function('self', code)(self);
    const fire = async (type, event) => {
      const waits = [];
      listeners[type]({ ...event, waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
    };
    return { fire, shown, opened, self };
  }
  const push = (data) => ({ data: { json: () => (typeof data === 'string' ? JSON.parse(data) : data) } });

  test('shows the server\'s short text when the app is not in front', async () => {
    const w = worker({ windows: [{ visibilityState: 'hidden' }] });
    await w.fire('push', push({ title: 'নতুন অর্ডার', body: 'টেবিল ৫', tag: 'order-1', url: '/staff/waiter' }));
    expect(w.shown).toHaveLength(1);
    expect(w.shown[0]).toMatchObject({ title: 'নতুন অর্ডার', options: { body: 'টেবিল ৫', tag: 'order-1', data: { url: '/staff/waiter' } } });
  });

  test('stays quiet when the app is open and visible (it makes its own sound)', async () => {
    const w = worker({ windows: [{ visibilityState: 'visible' }] });
    await w.fire('push', push({ title: 'x', body: 'y' }));
    expect(w.shown).toHaveLength(0);
  });

  test('a message that is not JSON, or has no title, still shows something and never throws; long text is cut', async () => {
    const w = worker();
    await w.fire('push', { data: { json: () => { throw new Error('not json'); } } });
    await w.fire('push', push({ body: 'b'.repeat(500), title: 't'.repeat(500) }));
    expect(w.shown[0].title).toBe('RestoQR');
    expect(w.shown[1].title).toHaveLength(80);
    expect(w.shown[1].options.body).toHaveLength(160);
  });

  test('a tap opens only a page of this site: anything else goes to the waiter screen', async () => {
    for (const [url, expected] of [['/staff/kitchen', '/staff/kitchen'], ['https://evil.example/x', '/staff/waiter'], ['//evil.example', '/staff/waiter'], ['javascript:alert(1)', '/staff/waiter'], [undefined, '/staff/waiter']]) {
      const w = worker();
      await w.fire('notificationclick', { notification: { close: vi.fn(), data: { url } } });
      expect(w.opened).toEqual([expected]);
    }
  });

  test('a tap brings the open app forward and moves it to the page', async () => {
    const open = { url: 'https://app.example/staff/cashier', focus: vi.fn(async () => {}), navigate: vi.fn(async () => {}) };
    const w = worker({ windows: [open] });
    await w.fire('notificationclick', { notification: { close: vi.fn(), data: { url: '/staff/kitchen' } } });
    expect(open.focus).toHaveBeenCalled();
    expect(open.navigate).toHaveBeenCalledWith('/staff/kitchen');
    expect(w.opened).toEqual([]);
  });
});
