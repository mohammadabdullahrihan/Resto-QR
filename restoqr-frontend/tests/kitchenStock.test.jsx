import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import KitchenHome from '../src/features/kitchen/KitchenHome.jsx';
import { queryClient } from '../src/lib/queryClient.js';
import { apiError, mockApi, renderScreen } from './helpers/render.jsx';
import { makeSocket, setOnline } from './waiterFixtures.js';

const socket = vi.hoisted(() => ({ current: null }));
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket.current, connectSocket: () => socket.current, disconnectSocket: () => {} }));

vi.setConfig({ testTimeout: 20_000 }); // first test of a file also loads the area's strings

const item = (id, nameBn, categoryId, extra = {}) => ({ id, categoryId, nameBn, nameEn: null, price: 10000, variants: [], isAvailable: true, isActive: true, tags: [], sortOrder: 0, ...extra });
const categories = [
  { id: 'c1', nameBn: 'বিরিয়ানি', nameEn: 'Biryani', isActive: true, sortOrder: 0 },
  { id: 'c2', nameBn: 'পানীয়', nameEn: null, isActive: true, sortOrder: 1 },
  { id: 'c3', nameBn: 'পুরনো মেনু', nameEn: null, isActive: false, sortOrder: 2 },
];
const items = [
  item('i1', 'চিকেন বিরিয়ানি', 'c1'),
  item('i2', 'মাটন বিরিয়ানি', 'c1', { isAvailable: false }),
  item('i3', 'লাচ্ছি', 'c2'),
  item('i4', 'লুকানো আইটেম', 'c2', { isActive: false }),
  item('i5', 'পুরনো আইটেম', 'c3'),
];
const menu = { 'GET /kitchen/orders': { items: [], nextCursor: null }, 'GET /menu/categories': { items: categories }, 'GET /menu/items': { items } };

const sw = (name) => screen.getByRole('switch', { name: new RegExp(name) });
async function openDialog(extra = {}) {
  const api = mockApi({ ...menu, ...extra });
  renderScreen(<KitchenHome />, { user: { role: 'kitchen' } });
  const opener = await screen.findByRole('button', { name: 'মেনুর আইটেম শেষ/আছে' });
  opener.focus(); // a click does not move focus in jsdom; a real tap does
  fireEvent.click(opener);
  await screen.findByRole('dialog', { name: 'মেনুর আইটেম' });
  await screen.findByRole('switch', { name: /চিকেন বিরিয়ানি/ });
  return api;
}

beforeEach(() => {
  socket.current = makeSocket();
  setOnline(true);
});
afterEach(() => {
  queryClient.clear();
  setOnline(true);
});

describe('K1 sold-out switch dialog', () => {
  test('opens from the board, lists orderable dishes grouped by category and says which are sold out; the menu is only fetched once it is opened', async () => {
    const api = mockApi(menu);
    renderScreen(<KitchenHome />, { user: { role: 'kitchen' } });
    const opener = await screen.findByRole('button', { name: 'মেনুর আইটেম শেষ/আছে' });
    expect(api.calls('GET /menu/items')).toHaveLength(0);
    fireEvent.click(opener);

    const dialog = await screen.findByRole('dialog', { name: 'মেনুর আইটেম' });
    expect(await within(dialog).findByRole('heading', { name: 'বিরিয়ানি' })).toBeInTheDocument();
    expect(within(dialog).getByRole('heading', { name: 'পানীয়' })).toBeInTheDocument();
    expect(sw('চিকেন বিরিয়ানি')).toHaveAttribute('aria-checked', 'true');
    expect(sw('মাটন বিরিয়ানি')).toHaveAttribute('aria-checked', 'false');
    expect(sw('মাটন বিরিয়ানি')).toHaveTextContent('শেষ');
    expect(sw('চিকেন বিরিয়ানি')).toHaveTextContent('আছে');
    expect(within(dialog).getByTestId('sold-out-count')).toHaveTextContent('1টি আইটেম শেষ');
    // Hidden items and items of a switched-off category cannot be ordered, so they are not listed.
    expect(within(dialog).queryByText('লুকানো আইটেম')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('পুরনো আইটেম')).not.toBeInTheDocument();
  });

  test('every switch is at least 48 px tall (staff density) and the filter chip too', async () => {
    await openDialog();
    expect(sw('লাচ্ছি')).toHaveClass('staff:min-h-12');
    expect(screen.getByRole('button', { name: 'শুধু শেষ' })).toHaveClass('staff:min-h-12');
  });

  test('search narrows the list; "শুধু শেষ" shows only the sold-out dishes', async () => {
    await openDialog();
    fireEvent.change(screen.getByLabelText('আইটেম খুঁজুন'), { target: { value: 'লাচ্ছি' } });
    expect(screen.queryByRole('switch', { name: /চিকেন বিরিয়ানি/ })).not.toBeInTheDocument();
    expect(sw('লাচ্ছি')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('আইটেম খুঁজুন'), { target: { value: 'zzz' } });
    expect(await screen.findByText('কিছু পাওয়া যায়নি')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('আইটেম খুঁজুন'), { target: { value: '' } });

    const only = screen.getByRole('button', { name: 'শুধু শেষ' });
    fireEvent.click(only);
    expect(only).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('switch')).toHaveLength(1);
    expect(sw('মাটন বিরিয়ানি')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'পানীয়' })).not.toBeInTheDocument(); // empty groups disappear
  });

  test('"শুধু শেষ" with nothing sold out says so', async () => {
    await openDialog({ 'GET /menu/items': { items: items.map((i) => ({ ...i, isAvailable: true })) } });
    expect(screen.getByTestId('sold-out-count')).toHaveTextContent('কোনো আইটেম শেষ নয়');
    fireEvent.click(screen.getByRole('button', { name: 'শুধু শেষ' }));
    expect(screen.getAllByText('কোনো আইটেম শেষ নয়').length).toBeGreaterThan(1);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  test('two quick flips: the first answer does not bring back the old state of the second (no flicker), and one refetch follows the last answer', async () => {
    const stored = { i1: true, i3: true };
    const gates = {};
    const api = await openDialog({
      'GET /menu/items': () => ({ items: items.map((i) => (i.id in stored ? { ...i, isAvailable: stored[i.id] } : i)) }),
      'PATCH /menu/items/:id/availability': async (url, _init, body) => {
        const id = url.pathname.match(/items\/([^/]+)\/availability/)[1];
        await new Promise((r) => (gates[id] = r));
        stored[id] = body.isAvailable;
        return { item: { ...items[0], id, isAvailable: body.isAvailable } };
      },
    });
    const reads = () => api.calls('GET /menu/items').length;
    fireEvent.click(sw('চিকেন বিরিয়ানি'));
    fireEvent.click(sw('লাচ্ছি'));
    await waitFor(() => expect(api.calls('PATCH /menu/items/:id/availability')).toHaveLength(2));
    const before = reads();

    await act(async () => gates.i1()); // the first answer arrives while the second is still in flight
    expect(sw('লাচ্ছি')).toHaveAttribute('aria-checked', 'false'); // still the second tap's state, not the server's old one
    expect(reads()).toBe(before); // and nothing was refetched yet

    await act(async () => gates.i3());
    await waitFor(() => expect(reads()).toBe(before + 1)); // exactly one refetch after the last answer
    expect(sw('লাচ্ছি')).toHaveAttribute('aria-checked', 'false');
    expect(sw('চিকেন বিরিয়ানি')).toHaveAttribute('aria-checked', 'false');
  });

  test('flipping a switch sends {isAvailable} and shows the new state at once, before the server answers', async () => {
    let release;
    const gate = new Promise((r) => (release = r));
    const api = await openDialog({
      'PATCH /menu/items/:id/availability': async () => {
        await gate;
        return { item: { ...items[0], isAvailable: false } };
      },
    });
    fireEvent.click(sw('চিকেন বিরিয়ানি'));
    await waitFor(() => expect(sw('চিকেন বিরিয়ানি')).toHaveAttribute('aria-checked', 'false')); // optimistic
    await waitFor(() => expect(api.calls('PATCH /menu/items/:id/availability')).toHaveLength(1));
    expect(api.calls('PATCH /menu/items/:id/availability')[0]).toMatchObject({ path: '/menu/items/i1/availability', body: { isAvailable: false } });
    expect(screen.getByTestId('sold-out-count')).toHaveTextContent('2টি আইটেম শেষ');
    await act(async () => release());
  });

  test('bringing a sold-out dish back sends isAvailable: true', async () => {
    const api = await openDialog({ 'PATCH /menu/items/:id/availability': { item: { ...items[1], isAvailable: true } } });
    fireEvent.click(sw('মাটন বিরিয়ানি'));
    await waitFor(() => expect(api.calls('PATCH /menu/items/:id/availability')[0]?.body).toEqual({ isAvailable: true }));
  });

  test('if the server refuses, only that switch goes back and a toast says why', async () => {
    await openDialog({ 'PATCH /menu/items/:id/availability': apiError(500, 'INTERNAL') });
    fireEvent.click(sw('চিকেন বিরিয়ানি'));
    expect(await screen.findByText('কিছু একটা ভুল হয়েছে, আবার চেষ্টা করুন')).toBeInTheDocument();
    await waitFor(() => expect(sw('চিকেন বিরিয়ানি')).toHaveAttribute('aria-checked', 'true'));
    expect(sw('মাটন বিরিয়ানি')).toHaveAttribute('aria-checked', 'false'); // untouched
  });

  test('offline: the switches are disabled and a line explains why', async () => {
    setOnline(false);
    mockApi(menu);
    renderScreen(<KitchenHome />, { user: { role: 'kitchen' } });
    fireEvent.click(await screen.findByRole('button', { name: 'মেনুর আইটেম শেষ/আছে' }));
    expect(await screen.findByText('ইন্টারনেট ছাড়া শেষ/আছে বদলানো যায় না')).toBeInTheDocument();
    expect(await screen.findByRole('switch', { name: /লাচ্ছি/ })).toBeDisabled();
  });

  test('a failed load shows a retry inside the dialog', async () => {
    let fail = true;
    mockApi({ ...menu, 'GET /menu/items': () => (fail ? apiError(500, 'INTERNAL') : { items }) });
    renderScreen(<KitchenHome />, { user: { role: 'kitchen' } });
    fireEvent.click(await screen.findByRole('button', { name: 'মেনুর আইটেম শেষ/আছে' }));
    const dialog = await screen.findByRole('dialog', { name: 'মেনুর আইটেম' });
    expect(await within(dialog).findByText('কিছু একটা ভুল হয়েছে, আবার চেষ্টা করুন')).toBeInTheDocument();
    fail = false;
    fireEvent.click(within(dialog).getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await within(dialog).findByRole('switch', { name: /লাচ্ছি/ })).toBeInTheDocument();
  });

  test('Esc closes the dialog and focus returns to the button that opened it', async () => {
    await openDialog();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'মেনুর আইটেম শেষ/আছে' })).toHaveFocus();
  });
});
