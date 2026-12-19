import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { line, menuItem, menuRoutes, order, setOnline } from './waiterFixtures.js';
import i18n from '../src/i18n/index.js';
import OrderReview from '../src/features/waiter/OrderReview.jsx';

const user = { role: 'waiter' };
const screenUi = (
  <Routes>
    <Route path="/staff/waiter/orders/:id" element={<OrderReview />} />
    <Route path="/staff/waiter" element={<p>inbox page</p>} />
  </Routes>
);
const open = () => renderScreen(screenUi, { route: '/staff/waiter/orders/o1', user });
const routes = (extra = {}, o = order()) => ({ ...menuRoutes, 'GET /orders/:id': { order: o }, ...extra });

afterEach(() => setOnline(true));

describe('W2 order review', () => {
  test('shows the order and confirms it without sending items when nothing changed', async () => {
    const api = mockApi(routes({ 'PATCH /orders/:id/confirm': { order: order({ status: 'confirmed' }) } }));
    open();
    expect(await screen.findByText('টেবিল 5')).toBeInTheDocument();
    expect(screen.getByText('বিরিয়ানি')).toBeInTheDocument();
    expect(screen.getByText('৳575')).toBeInTheDocument(); // server total
    fireEvent.click(screen.getByRole('button', { name: 'কনফার্ম' }));
    expect(await screen.findByText('inbox page')).toBeInTheDocument();
    expect(api.calls('PATCH /orders/:id/confirm')[0].body).toEqual({});
    expect(api.calls('PATCH /orders/:id/confirm')[0].path).toBe('/orders/o1/confirm');
    expect(screen.getByText('অর্ডার #7 কনফার্ম হয়েছে')).toBeInTheDocument();
  });

  test('editing quantity and a note sends the edited lines and shows an estimate', async () => {
    const api = mockApi(routes({ 'PATCH /orders/:id/confirm': { order: order({ status: 'confirmed' }) } }));
    open();
    await screen.findByText('টেবিল 5');
    fireEvent.click(screen.getByRole('button', { name: 'বাড়ান' }));
    fireEvent.change(screen.getByLabelText('নোট'), { target: { value: ' ঝাল কম ' } });
    expect(screen.getByText('আনুমানিক হিসাব — চূড়ান্ত দাম সার্ভার ঠিক করবে।')).toBeInTheDocument();
    expect(screen.getByText('৳862.50')).toBeInTheDocument(); // 3 × 250 + 5 % + 10 %
    fireEvent.click(screen.getByRole('button', { name: 'কনফার্ম' }));
    await screen.findByText('inbox page');
    expect(api.calls('PATCH /orders/:id/confirm')[0].body).toEqual({ items: [{ menuItemId: 'm1', qty: 3, note: 'ঝাল কম' }] });
  });

  test('a variant line is sent back with its variantId, found in the menu by name', async () => {
    const o = order({ items: [line({ id: 'i3', menuItemId: 'm3', name: 'লাচ্ছি', variant: { name: 'বড়', priceDelta: 2000 }, unitPrice: 10000, qty: 1, lineTotal: 10000 })] });
    const api = mockApi(routes({ 'PATCH /orders/:id/confirm': { order: o } }, o));
    open();
    await screen.findByText('লাচ্ছি');
    await waitFor(() => expect(screen.getByRole('button', { name: 'বাড়ান' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'বাড়ান' }));
    fireEvent.click(screen.getByRole('button', { name: 'কনফার্ম' }));
    await screen.findByText('inbox page');
    expect(api.calls('PATCH /orders/:id/confirm')[0].body.items).toEqual([{ menuItemId: 'm3', variantId: 'v1', qty: 2 }]);
  });

  test('a line whose variant cannot be found cannot be edited (it would lose the variant), but the order can still be confirmed', async () => {
    const o = order({ items: [line({ menuItemId: 'm3', name: 'লাচ্ছি', variant: { name: 'পুরনো', priceDelta: 0 } })] });
    mockApi(routes({}, o));
    open();
    expect(await screen.findByText('এই অর্ডার এডিট করা যাচ্ছে না। কনফার্ম বা রিজেক্ট করতে পারবেন।')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'বাড়ান' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'কনফার্ম' })).toBeEnabled();
  });

  test('add item through the menu picker; sold-out items cannot be picked', async () => {
    const api = mockApi(routes({ 'PATCH /orders/:id/confirm': { order: order() } }));
    open();
    await screen.findByText('টেবিল 5');
    fireEvent.click(screen.getByRole('button', { name: 'আইটেম যোগ করুন' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('কাবাব')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /কাবাব/ })).toBeDisabled();
    expect(within(dialog).getByText('শেষ')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /কোক/ }));
    expect(within(dialog).getByText('কোক যোগ হয়েছে')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'হয়েছে' }));
    fireEvent.click(screen.getByRole('button', { name: 'কনফার্ম' }));
    await screen.findByText('inbox page');
    expect(api.calls('PATCH /orders/:id/confirm')[0].body.items).toEqual([
      { menuItemId: 'm1', qty: 2 },
      { menuItemId: 'm2', qty: 1 },
    ]);
  });

  test('removing a line offers undo; the last line cannot be removed', async () => {
    const o = order({ items: [line(), line({ id: 'i2', menuItemId: 'm2', name: 'কোক', qty: 1, unitPrice: 4000 })] });
    mockApi(routes({}, o));
    open();
    await screen.findByText('কোক');
    fireEvent.click(screen.getByRole('button', { name: 'সরান' })); // the second line is at qty 1: minus becomes remove
    expect(screen.queryByText('কোক')).not.toBeInTheDocument();
    expect(await screen.findByText('কোক সরানো হয়েছে')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'সরান' })).not.toBeInTheDocument(); // one line left
    fireEvent.click(document.querySelector('[data-undo]')); // the inline undo next to the list (the toast has its own)
    expect(await screen.findByText('কোক')).toBeInTheDocument();
  });

  test('removing a line: undo is offered inline AND in the toast, focus moves to the next row, undo puts focus back on the restored row', async () => {
    const o = order({ items: [line({ qty: 1 }), line({ id: 'i2', menuItemId: 'm2', name: 'কোক', qty: 1, unitPrice: 4000 })] });
    mockApi(routes({}, o));
    open();
    await screen.findByText('কোক');
    fireEvent.click(screen.getAllByRole('button', { name: 'সরান' })[0]); // remove the first line
    expect(screen.queryByText('বিরিয়ানি সরানো হয়েছে — ভুল হলে ফিরিয়ে আনুন')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'ফিরিয়ে আনুন' })).toHaveLength(2); // toast + inline bar
    const cokeRow = screen.getByText('কোক').closest('li');
    expect(cokeRow.contains(document.activeElement)).toBe(true);
    expect(document.activeElement.tagName).toBe('BUTTON');

    fireEvent.click(document.querySelector('[data-undo]'));
    const rows = screen.getAllByRole('listitem').filter((li) => li.hasAttribute('data-line-key'));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('বিরিয়ানি');
    expect(rows[0].contains(document.activeElement)).toBe(true);
    expect(document.querySelector('[data-undo]')).toBeNull(); // the bar is gone once used
  });

  test('the inline undo goes away by itself after about 8 seconds', async () => {
    const o = order({ items: [line({ qty: 1 }), line({ id: 'i2', menuItemId: 'm2', name: 'কোক', qty: 1, unitPrice: 4000 })] });
    mockApi(routes({}, o));
    open();
    await screen.findByText('কোক');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getAllByRole('button', { name: 'সরান' })[0]);
      expect(document.querySelector('[data-undo]')).not.toBeNull();
      act(() => vi.advanceTimersByTime(7000));
      expect(document.querySelector('[data-undo]')).not.toBeNull();
      act(() => vi.advanceTimersByTime(1500));
      expect(document.querySelector('[data-undo]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test('item names follow the interface language and fall back to Bangla', async () => {
    const o = order({ items: [line({ qty: 2 }), line({ id: 'i3', menuItemId: 'm3', name: 'লাচ্ছি', variant: null, qty: 1 })] });
    mockApi(routes({ 'GET /menu/items': { items: [menuItem(), menuItem({ id: 'm3', nameBn: 'লাচ্ছি', nameEn: undefined })] } }, o));
    await i18n.changeLanguage('en');
    try {
      renderScreen(screenUi, { route: '/staff/waiter/orders/o1', user, language: 'en' });
      expect(await screen.findByText('Biryani')).toBeInTheDocument(); // nameEn from the menu
      expect(screen.getByText('লাচ্ছি')).toBeInTheDocument(); // no English name: Bangla, not blank
      expect(screen.queryByText('বিরিয়ানি')).not.toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('bn');
    }
  });

  test('no connection on a cold start: says so with Retry instead of a skeleton that never ends', async () => {
    mockApi({ ...menuRoutes, 'GET /orders/:id': () => { throw new Error('offline'); } });
    open();
    expect(await screen.findByText('ইন্টারনেট সংযোগ নেই')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' })).toBeInTheDocument();
  });

  test('reject needs a reason, sends it, and returns to the inbox', async () => {
    const api = mockApi(routes({ 'PATCH /orders/:id/reject': { order: order({ status: 'rejected' }) } }));
    open();
    await screen.findByText('টেবিল 5');
    fireEvent.click(screen.getByRole('button', { name: 'রিজেক্ট' }));
    const dialog = await screen.findByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: 'রিজেক্ট করুন' });
    expect(submit).toBeDisabled();
    fireEvent.click(within(dialog).getByLabelText('আইটেম শেষ'));
    fireEvent.change(within(dialog).getByLabelText('নোট'), { target: { value: 'কাবাব নেই' } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await screen.findByText('inbox page');
    expect(api.calls('PATCH /orders/:id/reject')[0].body).toEqual({ reasonCode: 'out_of_stock', note: 'কাবাব নেই' });
    expect(screen.getByText('অর্ডার #7 রিজেক্ট হয়েছে')).toBeInTheDocument();
  });

  test('ORDER_STATE_INVALID on confirm: toast and back to the inbox', async () => {
    mockApi(routes({ 'PATCH /orders/:id/confirm': apiError(409, 'ORDER_STATE_INVALID') }));
    open();
    await screen.findByText('টেবিল 5');
    fireEvent.click(screen.getByRole('button', { name: 'কনফার্ম' }));
    expect(await screen.findByText('inbox page')).toBeInTheDocument();
    expect(screen.getByText('অর্ডারের অবস্থা বদলে গেছে')).toBeInTheDocument();
  });

  test('ITEM_UNAVAILABLE flags the sold-out lines and stays on the screen', async () => {
    mockApi(routes({ 'PATCH /orders/:id/confirm': apiError(409, 'ITEM_UNAVAILABLE', { itemIds: ['m1'] }) }));
    open();
    await screen.findByText('টেবিল 5');
    fireEvent.click(screen.getByRole('button', { name: 'কনফার্ম' }));
    expect(await screen.findByText('এখন পাওয়া যাচ্ছে না')).toBeInTheDocument();
    expect(screen.getByText('চিহ্নিত আইটেমগুলো সরিয়ে আবার কনফার্ম করুন।')).toBeInTheDocument();
    expect(screen.queryByText('inbox page')).not.toBeInTheDocument();
  });

  test('offline: confirm and reject are disabled with an explanation', async () => {
    setOnline(false);
    mockApi(routes());
    open();
    await screen.findByText('টেবিল 5');
    expect(screen.getByText('এই কাজের জন্য ইন্টারনেট দরকার')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'কনফার্ম' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'রিজেক্ট' })).toBeDisabled();
  });

  test('an order that is no longer placed is read-only; a ready one can be served', async () => {
    const api = mockApi(
      routes({ 'PATCH /orders/:id/status': { order: order({ status: 'served' }) } }, order({ status: 'ready', source: 'waiter' })),
    );
    open();
    await screen.findByText('টেবিল 5');
    expect(screen.getByText('প্রস্তুত')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'কনফার্ম' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'বাড়ান' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'পরিবেশিত' }));
    await waitFor(() => expect(api.calls('PATCH /orders/:id/status')[0].body).toEqual({ status: 'served' }));
  });

  test('a rejected order shows its reason', async () => {
    mockApi(routes({}, order({ status: 'rejected', rejectionReasonCode: 'wrong_table', rejectionNote: 'ভুল QR' })));
    open();
    expect(await screen.findByText('ভুল টেবিল — ভুল QR')).toBeInTheDocument();
  });

  test('an unknown order goes back to the inbox (staff never learn whether it exists elsewhere)', async () => {
    mockApi({ ...menuRoutes, 'GET /orders/:id': apiError(404, 'NOT_FOUND') });
    open();
    expect(await screen.findByText('inbox page')).toBeInTheDocument();
    expect(screen.getByText('পাওয়া যায়নি')).toBeInTheDocument();
  });

  test('a failed load shows a card with Retry and Home', async () => {
    let n = 0;
    mockApi({ ...menuRoutes, 'GET /orders/:id': () => (++n === 1 ? apiError(500, 'INTERNAL') : { order: order() }) });
    open();
    expect(await screen.findByText('কিছু একটা ভুল হয়েছে, আবার চেষ্টা করুন')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'হোমে যান' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByText('টেবিল 5')).toBeInTheDocument();
  });
});
