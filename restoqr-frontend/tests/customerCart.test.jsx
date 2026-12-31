import { fireEvent, screen, waitFor } from '@testing-library/react';
import { apiError, mockApi } from './helpers/render.jsx';
import { BASE, QR, SLUG, TOKEN, customerOrder, entryBody, item, renderCustomer, resetCustomer } from './customerHarness.jsx';
import { useCartStore } from '../src/stores/cartStore.js';

const ENTRY = 'GET /public/r/:slug/t/:qr';
const PLACE = 'POST /public/orders';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const seedCart = (lines) => {
  useCartStore.getState().load('t1');
  for (const l of lines) useCartStore.getState().add({ name: 'x', ...l });
};
const api = (over = {}) => mockApi({ [ENTRY]: entryBody({ sessionToken: null }), [PLACE]: [201, { order: customerOrder() }], 'GET /public/orders/:id': { order: customerOrder() }, ...over });

beforeEach(() => {
  resetCustomer();
  sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
});

describe('C3 cart', () => {
  test('empty cart: message and the one action back to the menu', async () => {
    api();
    renderCustomer(`${BASE}/cart`);
    expect(await screen.findByText('কার্ট খালি')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'মেনুতে ফিরুন' })[0]).toHaveAttribute('href', BASE);
  });

  test('lists the lines with an estimated total (subtotal, VAT, service charge)', async () => {
    localStorage.setItem('rq.cart.t1', JSON.stringify({ lines: [{ id: 'l1', menuItemId: 'i1', variantId: null, qty: 2, note: '', name: 'x' }], tableNote: '', attempt: null }));
    api();
    renderCustomer(`${BASE}/cart`);
    expect(await screen.findByText('কাচ্চি বিরিয়ানি')).toBeInTheDocument(); // survived a "reload": read from localStorage
    expect(screen.getAllByText('৳500')).toHaveLength(2); // line and subtotal
    expect(screen.getByText('৳25')).toBeInTheDocument(); // 5 % VAT
    expect(screen.getByText('৳50')).toBeInTheDocument(); // 10 % service
    expect(screen.getAllByText('৳575')).toHaveLength(2); // the summary total and the total beside the send button
    expect(screen.getByText(/আনুমানিক হিসাব/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'বিলের হিসাব' })).toHaveTextContent('৳575');
  });

  test('stepper changes the quantity; minus at 1 removes the line with an undo', async () => {
    api();
    seedCart([{ menuItemId: 'i1', qty: 1 }, { menuItemId: 'i4', qty: 1 }]);
    renderCustomer(`${BASE}/cart`);
    await screen.findByText('কাচ্চি বিরিয়ানি');
    fireEvent.click(screen.getAllByRole('button', { name: 'বাড়ান' })[0]);
    expect(useCartStore.getState().lines[0].qty).toBe(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'কমান' })[0]);
    expect(useCartStore.getState().lines[0].qty).toBe(1);

    fireEvent.click(screen.getAllByRole('button', { name: 'সরান' })[0]);
    expect(useCartStore.getState().lines).toHaveLength(1);
    // The undo is offered twice: in the toast and inline (which lasts 8 s).
    expect(await screen.findAllByRole('button', { name: 'ফিরিয়ে আনুন' })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'ফিরিয়ে আনুন' })[0]);
    expect(useCartStore.getState().lines.map((l) => l.menuItemId)).toEqual(['i1', 'i4']);
  });

  test('removing a row moves focus to the next row stepper and keeps an inline undo for 8 s', async () => {
    api();
    seedCart([{ menuItemId: 'i1', qty: 1 }, { menuItemId: 'i4', qty: 1 }]);
    renderCustomer(`${BASE}/cart`);
    await screen.findByText('কাচ্চি বিরিয়ানি');
    fireEvent.click(screen.getAllByRole('button', { name: 'সরান' })[0]);
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole('button', { name: 'সরান' })[0]));
    expect(screen.getByText('লাচ্ছি', { selector: 'p' })).toBeInTheDocument();
    expect(document.activeElement.closest('[data-cart-row]')).toHaveTextContent('লাচ্ছি');
    const inline = screen.getAllByRole('status').find((el) => el.querySelector('button'));
    expect(inline).toHaveTextContent('সরানো হয়েছে');
  });

  test('removing the last row leaves the empty cart with the undo focused', async () => {
    api();
    seedCart([{ menuItemId: 'i1', qty: 1 }]);
    renderCustomer(`${BASE}/cart`);
    await screen.findByText('কাচ্চি বিরিয়ানি');
    fireEvent.click(screen.getByRole('button', { name: 'সরান' }));
    expect(await screen.findByText('কার্ট খালি')).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toHaveTextContent('ফিরিয়ে আনুন'));
  });

  test('places the order: sends ids/qty/note only (no prices), a UUID clientOrderId, clears the cart and opens tracking', async () => {
    const fetchMock = api();
    seedCart([{ menuItemId: 'i2', variantId: 'v2', qty: 2, note: 'ঝাল কম' }]);
    renderCustomer(`${BASE}/cart`);
    fireEvent.change(await screen.findByLabelText('টেবিলের জন্য নোট'), { target: { value: 'দ্রুত দিন' } });
    fireEvent.click(screen.getByRole('button', { name: 'অর্ডার পাঠান' }));

    expect(await screen.findByText('অর্ডার #12')).toBeInTheDocument();
    const [sent] = fetchMock.calls(PLACE);
    expect(sent.body.clientOrderId).toMatch(UUID);
    expect(sent.body.items).toEqual([{ menuItemId: 'i2', variantId: 'v2', qty: 2, note: 'ঝাল কম' }]);
    expect(sent.body.tableNote).toBe('দ্রুত দিন');
    expect(JSON.stringify(sent.body)).not.toMatch(/price|total|status/i);
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/public/orders'));
    expect(call[1].headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(useCartStore.getState().lines).toEqual([]);
    expect(localStorage.getItem('rq.cart.t1')).toBeNull();
    expect(localStorage.getItem('rq.lastOrder.t1')).toBe('o1');
    expect(JSON.parse(localStorage.getItem('rq.orders.t1'))).toEqual(['o1']);
  });

  test('a network failure keeps the cart and the retry reuses the same clientOrderId', async () => {
    let n = 0;
    const fetchMock = api({ [PLACE]: () => (n++ === 0 ? Promise.reject(new TypeError('Failed to fetch')) : [201, { order: customerOrder() }]) });
    seedCart([{ menuItemId: 'i1', qty: 1 }]);
    renderCustomer(`${BASE}/cart`);
    fireEvent.click(await screen.findByRole('button', { name: 'অর্ডার পাঠান' }));
    expect(await screen.findByText(/পাঠানো যায়নি, আবার চেষ্টা করুন/)).toBeInTheDocument();
    expect(useCartStore.getState().lines).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByText('অর্ডার #12')).toBeInTheDocument();
    const ids = fetchMock.calls(PLACE).map((c) => c.body.clientOrderId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  test('ITEM_UNAVAILABLE flags the lines and blocks sending until they are removed', async () => {
    let rejected = false; // the menu only changes after the server has refused the order
    const soldOutMenu = entryBody({ sessionToken: null, categories: [{ id: 'c1', nameBn: 'ভাত', nameEn: null, items: [item(), item({ id: 'i2', nameBn: 'তেহারি', price: 18000, isAvailable: false })] }] });
    api({ [PLACE]: () => {
        rejected = true;
        return apiError(409, 'ITEM_UNAVAILABLE', { itemIds: ['i2'] });
      },
      [ENTRY]: () => (rejected ? soldOutMenu : entryBody({ sessionToken: null })),
    });
    seedCart([{ menuItemId: 'i1', qty: 1 }, { menuItemId: 'i2', qty: 1, name: 'তেহারি' }]);
    renderCustomer(`${BASE}/cart`);
    fireEvent.click(await screen.findByRole('button', { name: 'অর্ডার পাঠান' }));

    expect(await screen.findByText('কিছু আইটেম এখন পাওয়া যাচ্ছে না। সেগুলো সরিয়ে আবার পাঠান।')).toBeInTheDocument();
    expect(screen.getByText('এই আইটেম এখন শেষ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'অর্ডার পাঠান' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'কার্ট থেকে সরান' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'অর্ডার পাঠান' })).toBeEnabled());
    expect(useCartStore.getState().lines.map((l) => l.menuItemId)).toEqual(['i1']);
  });

  test('a line whose item is already sold out in the menu is flagged without sending anything', async () => {
    const fetchMock = api();
    seedCart([{ menuItemId: 'i3', qty: 1, name: 'মোরগ পোলাও' }]);
    renderCustomer(`${BASE}/cart`);
    expect(await screen.findByText('এই আইটেম এখন শেষ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'অর্ডার পাঠান' })).toBeDisabled();
    expect(fetchMock.calls(PLACE)).toHaveLength(0);
  });

  test('an item removed from the menu shows as gone', async () => {
    api();
    seedCart([{ menuItemId: 'deleted', qty: 1, name: 'পুরনো আইটেম' }]);
    renderCustomer(`${BASE}/cart`);
    expect(await screen.findByText('পুরনো আইটেম')).toBeInTheDocument();
    expect(screen.getByText('এই আইটেম আর মেনুতে নেই')).toBeInTheDocument();
  });

  test('ORDERS_DISABLED from the server shows the message', async () => {
    api({ [PLACE]: apiError(409, 'ORDERS_DISABLED') });
    seedCart([{ menuItemId: 'i1', qty: 1 }]);
    renderCustomer(`${BASE}/cart`);
    fireEvent.click(await screen.findByRole('button', { name: 'অর্ডার পাঠান' }));
    expect(await screen.findAllByText('এখন অর্ডার নেওয়া বন্ধ')).not.toHaveLength(0);
  });

  test('RATE_LIMITED uses the standard message', async () => {
    api({ [PLACE]: apiError(429, 'RATE_LIMITED') });
    seedCart([{ menuItemId: 'i1', qty: 1 }]);
    renderCustomer(`${BASE}/cart`);
    fireEvent.click(await screen.findByRole('button', { name: 'অর্ডার পাঠান' }));
    expect(await screen.findByText('কিছুক্ষণ পরে আবার চেষ্টা করুন')).toBeInTheDocument();
  });

  test('a price change between estimate and server total is announced on the tracking page', async () => {
    api({ [PLACE]: [201, { order: customerOrder({ total: 60000 }) }], 'GET /public/orders/:id': { order: customerOrder({ total: 60000 }) } });
    seedCart([{ menuItemId: 'i1', qty: 2 }]);
    renderCustomer(`${BASE}/cart`);
    fireEvent.click(await screen.findByRole('button', { name: 'অর্ডার পাঠান' }));
    expect(await screen.findByText('দাম বদলেছে। নিচে চূড়ান্ত মূল্য দেখুন।')).toBeInTheDocument();
  });

  test('offline: sending is disabled and the cart is kept', async () => {
    const { sessionToken: _t, ...cached } = entryBody();
    localStorage.setItem(`rq.menu.${SLUG}.${QR}`, JSON.stringify(cached));
    mockApi({ [ENTRY]: () => Promise.reject(new TypeError('Failed to fetch')) });
    seedCart([{ menuItemId: 'i1', qty: 1 }]);
    renderCustomer(`${BASE}/cart`);
    expect(await screen.findByText('ইন্টারনেট নেই — অর্ডার পাঠানো যাবে না')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'অর্ডার পাঠান' })).toBeDisabled();
  });

  test('a dead table token while sending shows the scan-again card', async () => {
    api({ [PLACE]: apiError(401, 'TABLE_TOKEN_INVALID') });
    seedCart([{ menuItemId: 'i1', qty: 1 }]);
    renderCustomer(`${BASE}/cart`);
    fireEvent.click(await screen.findByRole('button', { name: 'অর্ডার পাঠান' }));
    expect(await screen.findByText('এই QR কোডটি কাজ করছে না')).toBeInTheDocument();
    expect(useCartStore.getState().lines).toHaveLength(1); // nothing is lost
  });
});

describe('cartStore', () => {
  beforeEach(() => useCartStore.getState().load('tA'));

  test('is stored per table and survives a reload', () => {
    useCartStore.getState().add({ menuItemId: 'i1', qty: 1, name: 'a' });
    expect(JSON.parse(localStorage.getItem('rq.cart.tA')).lines).toHaveLength(1);
    useCartStore.getState().load('tB');
    expect(useCartStore.getState().lines).toEqual([]);
    useCartStore.getState().load('tA');
    expect(useCartStore.getState().lines).toHaveLength(1);
  });

  test('merges identical lines and caps quantity (20) and lines (30)', () => {
    const s = useCartStore.getState();
    s.add({ menuItemId: 'i1', qty: 15, name: 'a' });
    s.add({ menuItemId: 'i1', qty: 15, name: 'a' });
    expect(useCartStore.getState().lines).toMatchObject([{ qty: 20 }]);
    s.add({ menuItemId: 'i1', qty: 1, note: 'ঝাল', name: 'a' });
    expect(useCartStore.getState().lines).toHaveLength(2);
    for (let i = 0; i < 28; i++) expect(useCartStore.getState().add({ menuItemId: `x${i}`, qty: 1, name: 'x' })).toBe(true);
    expect(useCartStore.getState().add({ menuItemId: 'overflow', qty: 1, name: 'x' })).toBe(false);
  });

  test('clientOrderId is stable for the same content and changes when the cart changes', () => {
    const s = useCartStore.getState();
    s.add({ menuItemId: 'i1', qty: 1, name: 'a' });
    const first = s.clientOrderId();
    expect(useCartStore.getState().clientOrderId()).toBe(first);
    expect(JSON.parse(localStorage.getItem('rq.cart.tA')).attempt.clientOrderId).toBe(first); // persisted: survives a reload
    s.setQty(useCartStore.getState().lines[0].id, 2);
    const second = useCartStore.getState().clientOrderId();
    expect(second).not.toBe(first);
    expect(second).toMatch(UUID);
  });
});
