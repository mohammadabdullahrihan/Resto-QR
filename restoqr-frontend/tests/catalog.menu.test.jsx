import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { renderRoutes } from './catalogRender.jsx';
import MenuPage from '../src/features/admin/catalog/MenuPage.jsx';
import { catalogRoutes } from '../src/features/admin/catalog/routes.jsx';
import { findPageAlert } from './opsPageAlert.js';

// The first screen of a file loads lazily and CI machines are shared: give async queries room.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 30000 });

const cats = [
  { id: 'c1', nameBn: 'ভাত', nameEn: null, sortOrder: 0, isActive: true },
  { id: 'c2', nameBn: 'পানীয়', nameEn: null, sortOrder: 1, isActive: true },
];
const item = (o) => ({ id: 'i1', categoryId: 'c1', nameBn: 'বিরিয়ানি', nameEn: null, descriptionBn: null, price: 25000, image: null, variants: [], isAvailable: true, isActive: true, prepTimeMin: null, tags: [], sortOrder: 0, ...o });
const items = [item({}), item({ id: 'i2', nameBn: 'খিচুড়ি', price: 15000, isAvailable: false }), item({ id: 'i3', categoryId: 'c2', nameBn: 'লাচ্ছি', price: 8000 })];

const base = (extra = {}) => ({ 'GET /menu/categories': { items: cats }, 'GET /menu/items': { items }, ...extra });
const show = () => renderScreen(<MenuPage />, { user: { role: 'manager' } });

describe('A1 menu list', () => {
  test('lists categories and the selected category items with prices; switching category swaps the list', async () => {
    mockApi(base());
    show();
    expect(await screen.findByText('বিরিয়ানি')).toBeInTheDocument();
    expect(screen.getByText('৳250')).toBeInTheDocument();
    expect(screen.getByText('খিচুড়ি')).toBeInTheDocument();
    expect(screen.queryByText('লাচ্ছি')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^পানীয়\s*1টি আইটেম/ }));
    expect(await screen.findByText('লাচ্ছি')).toBeInTheDocument();
    expect(screen.queryByText('বিরিয়ানি')).not.toBeInTheDocument();
  });

  test('sold-out items say "শেষ" in words, not only colour', async () => {
    mockApi(base());
    show();
    const sw = await screen.findByRole('switch', { name: /খিচুড়ি/ });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    expect(within(sw).getByText('শেষ')).toBeInTheDocument();
  });

  test('a counted dish shows how many are left (a low count in the warning tone); an uncounted or empty one shows nothing extra', async () => {
    mockApi(base({ 'GET /menu/items': { items: [item({ stockQty: 3 }), item({ id: 'i2', nameBn: 'খিচুড়ি', stockQty: 40 }), item({ id: 'i4', nameBn: 'পোলাও', stockQty: 0, isAvailable: false }), item({ id: 'i5', nameBn: 'ভর্তা', stockQty: null })] } }));
    show();
    await screen.findByText('বিরিয়ানি');
    expect(screen.getByText('স্টক 3')).toBeInTheDocument();
    expect(screen.getByText('স্টক 40')).toBeInTheDocument();
    expect(screen.queryByText('স্টক 0')).not.toBeInTheDocument(); // the sold-out switch already says it
    expect(screen.getAllByText(/^স্টক \d+$/)).toHaveLength(2);
  });

  test('availability switch flips at once and sends PATCH /availability', async () => {
    let release;
    const gate = new Promise((r) => (release = r));
    const fetch = mockApi(base({ 'PATCH /menu/items/:id/availability': async () => { await gate; return { item: item({ isAvailable: false }) }; } }));
    show();
    const sw = await screen.findByRole('switch', { name: /বিরিয়ানি/ });
    fireEvent.click(sw);
    // optimistic: flipped before the server answered
    await waitFor(() => expect(screen.getByRole('switch', { name: /বিরিয়ানি/ })).toHaveAttribute('aria-checked', 'false'));
    expect(fetch.calls('PATCH /menu/items/:id/availability')[0].body).toEqual({ isAvailable: false });
    release();
  });

  test('a failed switch rolls back and shows a toast', async () => {
    mockApi(base({ 'PATCH /menu/items/:id/availability': apiError(500, 'INTERNAL') }));
    show();
    fireEvent.click(await screen.findByRole('switch', { name: /বিরিয়ানি/ }));
    expect(await findPageAlert()).toHaveTextContent('কিছু একটা ভুল হয়েছে');
    await waitFor(() => expect(screen.getByRole('switch', { name: /বিরিয়ানি/ })).toHaveAttribute('aria-checked', 'true'));
  });

  test('empty menu asks for the first category and creating one sends POST', async () => {
    const fetch = mockApi({
      'GET /menu/categories': { items: [] },
      'GET /menu/items': { items: [] },
      'POST /menu/categories': [201, { category: cats[0] }],
    });
    show();
    expect(await screen.findByText('প্রথম ক্যাটাগরি যোগ করুন')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'ক্যাটাগরি যোগ করুন' })[0]);
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('নাম (বাংলা)'), { target: { value: 'ভাত' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'সেভ করুন' }));
    await waitFor(() => expect(fetch.calls('POST /menu/categories')).toHaveLength(1));
    expect(fetch.calls('POST /menu/categories')[0].body).toEqual({ nameBn: 'ভাত', isActive: true });
  });

  test('duplicate category name shows a field error', async () => {
    mockApi({ ...base(), 'POST /menu/categories': apiError(409, 'DUPLICATE') });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'ক্যাটাগরি যোগ করুন' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('নাম (বাংলা)'), { target: { value: 'ভাত' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'সেভ করুন' }));
    expect(await within(dialog).findByText('এই নামে ক্যাটাগরি আগেই আছে')).toBeInTheDocument();
  });

  test('moving a category up sends the full new order', async () => {
    const fetch = mockApi(base({ 'PUT /menu/categories/order': { items: [cats[1], cats[0]] } }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'পানীয় উপরে নিন' }));
    await waitFor(() => expect(fetch.calls('PUT /menu/categories/order')).toHaveLength(1));
    expect(fetch.calls('PUT /menu/categories/order')[0].body).toEqual({ ids: ['c2', 'c1'] });
  });

  test('deleting a category that still has items shows the IN_USE message', async () => {
    mockApi(base({ 'DELETE /menu/categories/:id': apiError(409, 'IN_USE') }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'ভাত এডিট করুন' }));
    fireEvent.click(await screen.findByRole('button', { name: 'ক্যাটাগরি মুছুন' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'মুছুন' }));
    expect(await findPageAlert()).toHaveTextContent('এই ক্যাটাগরিতে আইটেম আছে');
  });

  test('deleting an item asks first; an item used in orders is only hidden', async () => {
    const fetch = mockApi(base({ 'DELETE /menu/items/:id': [200, { hidden: true }] }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'বিরিয়ানি মুছুন' }));
    const dialog = await screen.findByRole('dialog');
    expect(fetch.calls('DELETE /menu/items/:id')).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'মুছুন' }));
    expect(await screen.findByText(/লুকিয়ে রাখা হয়েছে/)).toBeInTheDocument();
  });

  test('error with nothing cached shows a full card with Retry, then recovers', async () => {
    let fail = true;
    mockApi({ 'GET /menu/categories': () => (fail ? apiError(500, 'INTERNAL') : { items: cats }), 'GET /menu/items': { items } });
    show();
    expect(await findPageAlert()).toHaveTextContent('কিছু একটা ভুল হয়েছে');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByText('বিরিয়ানি')).toBeInTheDocument();
  });

  test('loading shows a skeleton, not a spinner-only page', () => {
    mockApi({ 'GET /menu/categories': () => new Promise(() => {}), 'GET /menu/items': { items } });
    show();
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  test('offline: edit actions are disabled and the banner explains', async () => {
    mockApi(base());
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    try {
      show();
      expect(await screen.findByText('এই কাজের জন্য ইন্টারনেট দরকার')).toBeInTheDocument();
      expect(screen.getByRole('switch', { name: /বিরিয়ানি/ })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'ক্যাটাগরি যোগ করুন' })).toBeDisabled();
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    }
  });
});

describe('role gating of the catalog routes', () => {
  const routes = [
    { path: '/admin', children: catalogRoutes },
    { path: '/staff/waiter', element: <p>waiter home</p> },
  ];
  test('a waiter is sent to their own home', async () => {
    mockApi(base());
    renderRoutes(routes, { route: '/admin/menu', user: { role: 'waiter' } });
    expect(await screen.findByText('waiter home')).toBeInTheDocument();
  });
  test('an owner sees the menu', async () => {
    mockApi(base());
    renderRoutes(routes, { route: '/admin/menu', user: { role: 'owner' } });
    expect(await screen.findByText('বিরিয়ানি')).toBeInTheDocument();
  });
});
