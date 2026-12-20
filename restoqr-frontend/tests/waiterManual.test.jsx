import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { menuRoutes, setOnline } from './waiterFixtures.js';
import { db } from '../src/lib/offlineDb.js';
import { flush } from '../src/lib/syncQueue.js';
import ManualOrder from '../src/features/waiter/ManualOrder.jsx';

const user = { role: 'waiter' };
const ui = (
  <Routes>
    <Route path="/staff/waiter/new" element={<ManualOrder />} />
    <Route path="/staff/waiter" element={<p>inbox page</p>} />
  </Routes>
);
const open = () => renderScreen(ui, { route: '/staff/waiter/new', user });

beforeEach(async () => {
  setOnline(true);
  await Promise.all([db.outbox.clear(), db.menuCache.clear()]);
});
afterEach(() => setOnline(true));

async function fillOrder() {
  fireEvent.click(await screen.findByRole('button', { name: '6' })); // table
  fireEvent.click(await screen.findByRole('button', { name: /বিরিয়ানি/ }));
  fireEvent.click(screen.getByRole('button', { name: 'বাড়ান' }));
}

describe('W3 manual order', () => {
  test('picks a table and items, sends through the outbox with a stable clientOrderId', async () => {
    const api = mockApi({ ...menuRoutes, 'POST /orders': [201, { order: { id: 'o1' } }] });
    open();
    await fillOrder();
    expect(await screen.findAllByText('৳575')).toHaveLength(2); // 2 × 250 + 5 % + 10 % (estimate): in the cart's total and in the send bar
    fireEvent.click(screen.getByRole('button', { name: 'পাঠান' }));
    expect(await screen.findByText('inbox page')).toBeInTheDocument();
    const [post] = api.calls('POST /orders');
    expect(post.body).toEqual({ clientOrderId: expect.stringMatching(/^[0-9a-f-]{36}$/), tableId: 't2', items: [{ menuItemId: 'm1', qty: 2 }] });
    expect(screen.getByText('অর্ডার পাঠানো হয়েছে')).toBeInTheDocument();
    expect(await db.outbox.count()).toBe(0);
  });

  test('variants are picked individually and sent with their variantId; table note and line note are sent', async () => {
    const api = mockApi({ ...menuRoutes, 'POST /orders': [201, { order: { id: 'o1' } }] });
    open();
    fireEvent.click(await screen.findByRole('button', { name: '5' }));
    fireEvent.click(await screen.findByRole('button', { name: /বড়/ }));
    fireEvent.change(screen.getByLabelText('নোট'), { target: { value: 'বরফ ছাড়া' } });
    fireEvent.change(screen.getByLabelText('টেবিলের নোট'), { target: { value: 'জন্মদিন' } });
    fireEvent.click(screen.getByRole('button', { name: 'পাঠান' }));
    await screen.findByText('inbox page');
    expect(api.calls('POST /orders')[0].body).toMatchObject({ tableId: 't1', tableNote: 'জন্মদিন', items: [{ menuItemId: 'm3', variantId: 'v1', qty: 1, note: 'বরফ ছাড়া' }] });
  });

  test('removing a cart line: inline undo + toast, focus goes to the next row (or the cart heading when it was the last), undo restores it', async () => {
    mockApi({ ...menuRoutes });
    open();
    fireEvent.click(await screen.findByRole('button', { name: /বিরিয়ানি/ }));
    fireEvent.click(screen.getByRole('button', { name: /কোক/ }));
    const rows = () => document.querySelectorAll('li[data-line-key]');
    expect(rows()).toHaveLength(2);

    fireEvent.click(within(rows()[0]).getByRole('button', { name: 'সরান' })); // first line, qty 1: minus is "remove"
    expect(rows()).toHaveLength(1);
    expect(rows()[0].contains(document.activeElement)).toBe(true); // the next row took the focus
    expect(screen.getAllByRole('button', { name: 'ফিরিয়ে আনুন' })).toHaveLength(2);

    fireEvent.click(document.querySelector('[data-undo]'));
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toHaveTextContent('বিরিয়ানি');
    expect(rows()[0].contains(document.activeElement)).toBe(true);

    // remove both: the last removal leaves the focus on the cart heading, not on <body>
    fireEvent.click(within(rows()[0]).getByRole('button', { name: 'সরান' }));
    fireEvent.click(within(rows()[0]).getByRole('button', { name: 'সরান' }));
    expect(rows()).toHaveLength(0);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'অর্ডার' }));
  });

  test('send stays disabled until a table and an item are chosen', async () => {
    mockApi(menuRoutes);
    open();
    const send = await screen.findByRole('button', { name: 'পাঠান' });
    expect(send).toBeDisabled();
    expect(screen.getByText('টেবিল ও অন্তত একটি আইটেম বাছুন')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    expect(send).toBeDisabled();
  });

  test('offline: the order is queued ("সিঙ্কের অপেক্ষায়"), then sent once with the same id when the connection returns', async () => {
    // 1. online first, so the menu and tables are cached in IndexedDB
    mockApi(menuRoutes);
    const first = open();
    await screen.findByRole('button', { name: '5' });
    await waitFor(async () => expect(await db.menuCache.count()).toBe(3));
    first.unmount();

    // 2. offline: every request fails, the cached copy is used
    setOnline(false);
    mockApi({});
    open();
    expect(await screen.findByText('অফলাইন মেনু দেখানো হচ্ছে — দাম বদলে থাকতে পারে।')).toBeInTheDocument();
    await fillOrder();
    fireEvent.click(screen.getByRole('button', { name: 'পাঠান' }));
    expect(await screen.findByText('inbox page')).toBeInTheDocument();
    expect(screen.getByText('অর্ডার সিঙ্কের অপেক্ষায়')).toBeInTheDocument();
    const [queued] = await db.outbox.toArray();
    expect(queued).toMatchObject({ type: 'order', status: 'pending' });

    // 3. back online: sent once, with the id chosen on the screen
    setOnline(true);
    const api = mockApi({ 'POST /orders': [201, { order: { id: 'o1' } }] });
    await flush();
    expect(api.calls('POST /orders')).toHaveLength(1);
    expect(api.calls('POST /orders')[0].body.clientOrderId).toBe(queued.payload.clientOrderId);
    expect(await db.outbox.count()).toBe(0);
  });

  test('a server refusal parks the order (not lost) and tells the waiter why', async () => {
    mockApi({ ...menuRoutes, 'POST /orders': apiError(409, 'ITEM_UNAVAILABLE', { itemIds: ['m1'] }) });
    open();
    await fillOrder();
    fireEvent.click(screen.getByRole('button', { name: 'পাঠান' }));
    expect(await screen.findByText('কিছু আইটেম এখন পাওয়া যাচ্ছে না')).toBeInTheDocument();
    const [row] = await db.outbox.toArray();
    expect(row).toMatchObject({ status: 'failed', error: { code: 'ITEM_UNAVAILABLE', status: 409 } });
  });

  test('no cached menu and no connection: tells the waiter to open it once online', async () => {
    setOnline(false);
    mockApi({});
    open();
    expect(await screen.findByText('মেনু ক্যাশ হয়নি — একবার অনলাইনে খুলুন')).toBeInTheDocument();
  });

  test('no tables: asks to tell the manager', async () => {
    mockApi({ ...menuRoutes, 'GET /tables': { items: [] } });
    open();
    expect(await screen.findByText('টেবিল নেই — ম্যানেজারকে বলুন')).toBeInTheDocument();
  });

  test('search filters the menu and sold-out items are disabled', async () => {
    mockApi(menuRoutes);
    open();
    await screen.findByRole('button', { name: /বিরিয়ানি/ });
    expect(screen.getByRole('button', { name: /কাবাব/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('খুঁজুন'), { target: { value: 'coke' } });
    expect(screen.getByRole('button', { name: /কোক/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /বিরিয়ানি/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('খুঁজুন'), { target: { value: 'zzz' } });
    expect(screen.getByText('কিছু পাওয়া যায়নি')).toBeInTheDocument();
  });
});
