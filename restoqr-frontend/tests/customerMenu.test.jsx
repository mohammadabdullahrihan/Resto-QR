import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiError, mockApi } from './helpers/render.jsx';
import { BASE, QR, SLUG, TOKEN, entryBody, item, renderCustomer, resetCustomer } from './customerHarness.jsx';
import { useCartStore } from '../src/stores/cartStore.js';

const ENTRY = 'GET /public/r/:slug/t/:qr';

beforeEach(resetCustomer);
afterEach(async () => {
  vi.useRealTimers();
  const { default: i18n } = await import('../src/i18n/index.js');
  await i18n.changeLanguage('bn');
});

describe('C1 menu', () => {
  test('shows the restaurant, table, categories and items; sold-out items are disabled with a label', async () => {
    mockApi({ [ENTRY]: entryBody() });
    renderCustomer();
    expect(await screen.findByText('কাচ্চি বিরিয়ানি')).toBeInTheDocument();
    expect(screen.getByText('ডেমো রেস্টুরেন্ট')).toBeInTheDocument();
    expect(screen.getByText('টেবিল 5')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'মেনুর বিভাগ' })).toHaveTextContent('পানীয়');
    expect(screen.getByRole('heading', { name: 'ভাত' })).toBeInTheDocument();

    const soldOut = screen.getByRole('button', { name: /মোরগ পোলাও/ });
    expect(soldOut).toBeDisabled();
    expect(soldOut).toHaveTextContent('শেষ');
    expect(screen.getByRole('button', { name: /কাচ্চি বিরিয়ানি/ })).toBeEnabled();
  });

  test('images reserve their space (width/height) and lazy-load after the first four rows', async () => {
    const many = Array.from({ length: 6 }, (_, i) => item({ id: `m${i}`, nameBn: `আইটেম ${i}`, image: { url: `https://res.cloudinary.com/x/image/upload/v1/p${i}.jpg`, width: 800, height: 600 } }));
    mockApi({ [ENTRY]: entryBody({ categories: [{ id: 'c1', nameBn: 'সব', nameEn: null, items: many }] }) });
    const { container } = renderCustomer();
    await screen.findByText('আইটেম 0');
    const imgs = [...container.querySelectorAll('li img')]; // the dishes (the category chips carry their own 80 px copy)
    expect(imgs).toHaveLength(6);
    for (const img of imgs) {
      expect(img).toHaveAttribute('width', '400');
      expect(img).toHaveAttribute('height', '300');
      expect(img.getAttribute('src')).toContain('c_fill,w_400,h_300,f_auto,q_auto');
    }
    expect(imgs.map((i) => i.getAttribute('loading'))).toEqual(['eager', 'eager', 'eager', 'eager', 'lazy', 'lazy']);
  });

  test('a dish without a photo gets a soft placeholder tile instead of an image; the owner\'s tags show (first two)', async () => {
    const dish = item({ id: 'p1', nameBn: 'ডাল', image: null, tags: ['ঝাল', 'নিরামিষ', 'তৃতীয়'] });
    mockApi({ [ENTRY]: entryBody({ categories: [{ id: 'c1', nameBn: 'সব', nameEn: null, items: [dish] }] }) });
    const { container } = renderCustomer();
    const row = await screen.findByRole('button', { name: /ডাল/ });
    expect(container.querySelector('li img')).toBeNull();
    expect(row.querySelector('svg')).not.toBeNull(); // the dish icon tile (decorative)
    expect(row).toHaveTextContent('ঝাল');
    expect(row).toHaveTextContent('নিরামিষ');
    expect(row).not.toHaveTextContent('তৃতীয়');
  });

  test('each category chip carries a small photo of its first dish (or the plate tile), and a dish in the cart shows its count on the add button', async () => {
    useCartStore.getState().load('t1');
    useCartStore.getState().add({ menuItemId: 'i1', qty: 2, name: 'x' });
    mockApi({ [ENTRY]: entryBody() });
    const { container } = renderCustomer();
    const nav = await screen.findByRole('navigation', { name: 'মেনুর বিভাগ' });
    const chips = within(nav).getAllByRole('button');
    expect(chips[0].querySelector('img')).toBeNull(); // "ভাত": no dish has a photo -> the plate tile with the cloche icon
    expect(chips[0].querySelector('svg')).not.toBeNull();
    expect(chips[1].querySelector('img')).toHaveAttribute('src', expect.stringContaining('w_80,h_80')); // "পানীয়": the lassi photo, 80 px
    const card = screen.getByRole('button', { name: /কাচ্চি বিরিয়ানি/ });
    expect(card).toHaveTextContent('কার্টে 2'); // spoken; the circle shows the number
    expect(card.className).toContain('ring-primary');
    expect(container.querySelectorAll('ul')[0].className).toContain('grid-cols-2');
  });

  test('the category chips highlight the first section, follow a tap, and tapping jumps to the section', async () => {
    const jump = vi.fn();
    Element.prototype.scrollIntoView = jump;
    // tests/setup.js reports every watched element as visible at once (for whileInView); here nothing has scrolled into the top band yet.
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
    mockApi({ [ENTRY]: entryBody() });
    renderCustomer();
    const nav = await screen.findByRole('navigation', { name: 'মেনুর বিভাগ' });
    const chips = within(nav).getAllByRole('button');
    expect(chips[0]).toHaveAttribute('aria-current', 'true');
    expect(chips[1]).not.toHaveAttribute('aria-current');
    fireEvent.click(chips[1]);
    expect(chips[1]).toHaveAttribute('aria-current', 'true');
    expect(chips[0]).not.toHaveAttribute('aria-current');
    expect(jump).toHaveBeenCalledWith({ block: 'start' });
    vi.unstubAllGlobals();
    delete Element.prototype.scrollIntoView;
  });

  test('keeps the table token in sessionStorage only', async () => {
    mockApi({ [ENTRY]: entryBody() });
    renderCustomer();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    expect(sessionStorage.getItem(`rq.table.${SLUG}.${QR}`)).toBe(TOKEN);
    const local = Object.keys(localStorage).map((k) => localStorage.getItem(k));
    expect(local.some((v) => v?.includes(TOKEN))).toBe(false);
  });

  test('a second visit sends the stored session and keeps it when the server answers sessionToken: null', async () => {
    sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
    const fetchMock = mockApi({ [ENTRY]: () => entryBody({ sessionToken: null }) });
    renderCustomer();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(sessionStorage.getItem(`rq.table.${SLUG}.${QR}`)).toBe(TOKEN);
  });

  test('item sheet: pick a variant, quantity and note, then add to cart; the bottom bar shows count and estimate', async () => {
    mockApi({ [ENTRY]: entryBody() });
    renderCustomer();
    fireEvent.click(await screen.findByRole('button', { name: /তেহারি/ }));
    const sheet = await screen.findByRole('dialog', { name: 'তেহারি' });
    fireEvent.click(within(sheet).getByRole('radio', { name: /ফুল/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'বাড়ান' }));
    fireEvent.change(within(sheet).getByLabelText('নোট'), { target: { value: 'ঝাল কম' } });
    const add = within(sheet).getByRole('button', { name: /কার্টে যোগ করুন/ });
    expect(add).toHaveTextContent('৳520'); // (180 + 80) x 2
    fireEvent.click(add);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(useCartStore.getState().lines).toMatchObject([{ menuItemId: 'i2', variantId: 'v2', qty: 2, note: 'ঝাল কম' }]);
    const bar = await screen.findByRole('link', { name: /কার্ট দেখুন/ }); // the cart pill is its own lazy chunk
    expect(bar).toHaveTextContent('2 আইটেম');
    expect(bar).toHaveTextContent('৳598'); // 520 + 5 % VAT + 10 % service
    expect(bar).toHaveAttribute('href', `${BASE}/cart`);
    expect(screen.getByRole('button', { name: /তেহারি/ })).toHaveTextContent('কার্টে 2');
  });

  test('the sheet closes with Escape', async () => {
    mockApi({ [ENTRY]: entryBody() });
    renderCustomer();
    fireEvent.click(await screen.findByRole('button', { name: /কাচ্চি বিরিয়ানি/ }));
    await screen.findByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('orders disabled: banner and the add button is disabled', async () => {
    mockApi({ [ENTRY]: entryBody({ ordersEnabled: false }) });
    renderCustomer();
    expect(await screen.findByText('এখন অর্ডার নেওয়া বন্ধ')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /কাচ্চি বিরিয়ানি/ }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('button', { name: /কার্টে যোগ করুন/ })).toBeDisabled();
  });

  test('item sheet: a dish with allergens lists them in the guest\'s language; one without shows no allergen line', async () => {
    const categories = [{ id: 'c1', nameBn: 'ভাত', nameEn: 'Rice', items: [item({ allergens: ['milk', 'peanuts'] }), item({ id: 'i2', nameBn: 'তেহারি', nameEn: null, allergens: [] })] }];
    mockApi({ [ENTRY]: entryBody({ categories }) });
    renderCustomer();
    fireEvent.click(await screen.findByRole('button', { name: /কাচ্চি বিরিয়ানি/ }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('অ্যালার্জি: দুধ, চীনাবাদাম।')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /তেহারি/ }));
    const second = await screen.findByRole('dialog');
    expect(within(second).queryByText(/অ্যালার্জি/)).not.toBeInTheDocument();
  });

  test('empty menu', async () => {
    mockApi({ [ENTRY]: entryBody({ categories: [] }) });
    renderCustomer();
    expect(await screen.findByText('মেনু এখনো তৈরি হয়নি')).toBeInTheDocument();
  });

  test('English shows English names when the owner filled them in', async () => {
    localStorage.setItem('lang', 'en');
    const { default: i18n } = await import('../src/i18n/index.js');
    await i18n.changeLanguage('en');
    mockApi({ [ENTRY]: entryBody() });
    renderCustomer();
    expect((await screen.findAllByText('Kacchi Biryani')).length).toBeGreaterThan(0);
    const fallback = screen.getByText('তেহারি'); // no nameEn: falls back to the stored Bangla ...
    expect(fallback).toHaveAttribute('lang', 'bn'); // ... and is marked so a screen reader switches voice
    expect(screen.getAllByText('খাসির মাংস দিয়ে')[0]).toHaveAttribute('lang', 'bn'); // the description is only stored in Bangla
    expect(screen.getAllByText('Kacchi Biryani')[0]).not.toHaveAttribute('lang');
  });

  test('the header wraps instead of truncating, and the chip row sticks to the top on its own', async () => {
    mockApi({ [ENTRY]: entryBody({ restaurant: { name: 'একটি খুব লম্বা নামের রেস্টুরেন্ট এবং কাবাব হাউস' } }) });
    const { container } = renderCustomer();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    const header = container.querySelector('header');
    expect(screen.getByText(/লম্বা নামের/).closest('.flex-wrap')).not.toBeNull(); // name, table chip and language toggle wrap at 200 % zoom
    expect(screen.getByText(/লম্বা নামের/).className).toContain('break-words');
    expect(header).toHaveTextContent('টেবিল 5');
    expect(screen.getByRole('navigation', { name: 'মেনুর বিভাগ' }).className).toContain('sticky');
  });

  test('without a logo the header shows the RestoQR mark (light and dark copy); with the restaurant\'s own logo only that image, at its size', async () => {
    mockApi({ [ENTRY]: entryBody() });
    const first = renderCustomer();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    const marks = [...first.container.querySelectorAll('header img')];
    expect(marks.map((i) => i.getAttribute('src'))).toEqual(['/brand/restoqr-mark-on-light.png', '/brand/restoqr-mark-on-dark.png']);
    expect(marks.every((i) => i.getAttribute('alt') === '')).toBe(true); // decorative: the restaurant's name is written beside it
    first.unmount();
    mockApi({ [ENTRY]: entryBody({ restaurant: { logo: { url: 'https://example.test/logo.png', width: 120, height: 120 } } }) });
    const second = renderCustomer();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    const logos = second.container.querySelectorAll('header img');
    expect(logos).toHaveLength(1); // the restaurant's own logo replaces ours, never both
    const logo = logos[0];
    expect(logo).toHaveAttribute('width', '120');
    expect(logo).toHaveAttribute('height', '120');
  });

  test('the bottom strip lets taps through except on its own buttons, and rows keep clear of it', async () => {
    useCartStore.getState().load('t1');
    useCartStore.getState().add({ menuItemId: 'i1', qty: 1, name: 'x' });
    mockApi({ [ENTRY]: entryBody() });
    renderCustomer();
    const cart = await screen.findByRole('link', { name: /কার্ট দেখুন/ });
    expect(cart.className).toContain('pointer-events-auto');
    expect(cart.closest('.pointer-events-none')).not.toBeNull();
    expect(screen.getByRole('button', { name: /কাচ্চি বিরিয়ানি/ }).closest('li').className).toContain('scroll-mb-strip');
  });

  test('a dish photo sits in a round disc, and the cart bar shows the item count in a badge next to the total', async () => {
    useCartStore.getState().load('t1');
    useCartStore.getState().add({ menuItemId: 'i1', qty: 3, name: 'x' });
    mockApi({ [ENTRY]: entryBody() });
    const { container } = renderCustomer();
    const bar = await screen.findByRole('link', { name: /কার্ট দেখুন/ });
    const badge = bar.querySelector('[aria-hidden="true"] span');
    expect(badge).toHaveTextContent('3');
    expect(bar.className).toContain('rounded-3xl');
    const photo = container.querySelector('li img');
    expect(photo.parentElement.className).toContain('dish-plate'); // the utility in index.css: a round disc with a white rim
    expect(photo).toHaveAttribute('alt', '');
  });

  test('a link to the last order of this table shows its status', async () => {
    localStorage.setItem('rq.lastOrder.t1', 'o1');
    sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
    mockApi({
      [ENTRY]: entryBody({ sessionToken: null }),
      'GET /public/orders/:id': { order: { id: 'o1', orderNo: 12, status: 'preparing', items: [], subtotal: 0, vat: 0, serviceCharge: 0, total: 0 } },
    });
    renderCustomer();
    const link = await screen.findByRole('link', { name: /আপনার অর্ডার #12/ });
    expect(link).toHaveAttribute('href', `${BASE}/order/o1`);
    expect(link).toHaveTextContent('রান্নায়');
  });
});

describe('two orders from one phone (D107)', () => {
  test('placing a second order keeps the first: the menu lists both, newest first, each with its own link', async () => {
    localStorage.setItem('rq.lastOrder.t1', 'o1'); // a phone from before the list existed
    localStorage.setItem('rq.orders.t1', JSON.stringify(['o2', 'o1']));
    sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
    mockApi({
      [ENTRY]: entryBody({ sessionToken: null }),
      'GET /public/orders/:id': (url) =>
        url.pathname.endsWith('/o2')
          ? { order: { id: 'o2', orderNo: 13, status: 'placed', items: [], subtotal: 0, vat: 0, serviceCharge: 0, total: 0 } }
          : { order: { id: 'o1', orderNo: 12, status: 'preparing', items: [], subtotal: 0, vat: 0, serviceCharge: 0, total: 0 } },
    });
    renderCustomer();
    const second = await screen.findByRole('link', { name: /আপনার অর্ডার #13/ });
    const first = await screen.findByRole('link', { name: /আপনার অর্ডার #12/ });
    expect(second).toHaveAttribute('href', `${BASE}/order/o2`);
    expect(first).toHaveAttribute('href', `${BASE}/order/o1`);
    expect(second.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // newest on top
  });

  test('a finished order drops out of the list, the other stays', async () => {
    localStorage.setItem('rq.orders.t1', JSON.stringify(['o2', 'o1']));
    sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
    mockApi({
      [ENTRY]: entryBody({ sessionToken: null }),
      'GET /public/orders/:id': (url) =>
        url.pathname.endsWith('/o2')
          ? { order: { id: 'o2', orderNo: 13, status: 'paid', items: [], subtotal: 0, vat: 0, serviceCharge: 0, total: 0 } }
          : { order: { id: 'o1', orderNo: 12, status: 'preparing', items: [], subtotal: 0, vat: 0, serviceCharge: 0, total: 0 } },
    });
    renderCustomer();
    expect(await screen.findByRole('link', { name: /আপনার অর্ডার #12/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /আপনার অর্ডার #13/ })).not.toBeInTheDocument();
  });
});

describe('C-ERR and failures', () => {
  test('an unknown or rotated QR shows the scan-again card, with no retry button', async () => {
    mockApi({ [ENTRY]: apiError(404, 'NOT_FOUND') });
    renderCustomer();
    expect(await screen.findByText('এই QR কোডটি কাজ করছে না')).toBeInTheDocument();
    expect(screen.getByText(/QR আবার স্ক্যান করুন/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'আবার চেষ্টা করুন' })).not.toBeInTheDocument();
    // The card is the page: a <main> with the headline as h1, and the reader can still switch language.
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'এই QR কোডটি কাজ করছে না' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'English' })).toBeInTheDocument();
  });

  test('a suspended restaurant shows an "unavailable" card without details', async () => {
    mockApi({ [ENTRY]: apiError(403, 'ACCOUNT_SUSPENDED') });
    renderCustomer();
    expect(await screen.findByRole('heading', { level: 1, name: 'এই রেস্টুরেন্ট এখন অর্ডার নিচ্ছে না' })).toBeInTheDocument();
  });

  test('a server error offers retry and recovers', async () => {
    let n = 0;
    mockApi({ [ENTRY]: () => (n++ === 0 ? apiError(500, 'INTERNAL') : entryBody()) });
    renderCustomer();
    expect(await screen.findByText('মেনু খোলা যায়নি')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByText('কাচ্চি বিরিয়ানি')).toBeInTheDocument();
  });

  test('offline with no saved menu: error card; with a saved menu: the menu, a banner, and ordering is off', async () => {
    mockApi({ [ENTRY]: () => Promise.reject(new TypeError('Failed to fetch')) });
    const first = renderCustomer();
    expect(await screen.findByText('মেনু খোলা যায়নি')).toBeInTheDocument();
    expect(screen.getByText('ইন্টারনেট সংযোগ নেই')).toBeInTheDocument();
    first.unmount();

    const { sessionToken: _t, ...cached } = entryBody();
    localStorage.setItem(`rq.menu.${SLUG}.${QR}`, JSON.stringify(cached));
    renderCustomer();
    expect(await screen.findByText('কাচ্চি বিরিয়ানি')).toBeInTheDocument();
    expect(screen.getByText('ইন্টারনেট নেই — অর্ডার পাঠানো যাবে না')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /কাচ্চি বিরিয়ানি/ }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByRole('button', { name: /কার্টে যোগ করুন/ })).toBeDisabled();
  });

  test('the menu is cached in localStorage after a good load (and the token is not part of it)', async () => {
    mockApi({ [ENTRY]: entryBody() });
    renderCustomer();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    const saved = localStorage.getItem(`rq.menu.${SLUG}.${QR}`);
    expect(saved).toContain('কাচ্চি বিরিয়ানি');
    expect(saved).not.toContain(TOKEN);
  });
});

describe('call waiter', () => {
  const calls = (over = {}) => ({ [ENTRY]: entryBody(), 'POST /public/calls': [201, { call: { id: 'k1', type: 'waiter', at: 'now' } }], ...over });

  test('asks first, then posts the call with the table token and starts the cooldown', async () => {
    const fetchMock = mockApi(calls());
    renderCustomer();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    fireEvent.click(screen.getByRole('button', { name: 'ওয়েটার ডাকুন' }));
    const dialog = await screen.findByRole('dialog', { name: 'ওয়েটার ডাকবেন?' });
    expect(fetchMock.calls('POST /public/calls')).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'ডাকুন' }));

    await waitFor(() => expect(fetchMock.calls('POST /public/calls')).toHaveLength(1));
    expect(fetchMock.calls('POST /public/calls')[0].body).toEqual({ type: 'waiter' });
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/public/calls'));
    expect(call[1].headers.Authorization).toBe(`Bearer ${TOKEN}`);
    const button = await screen.findByRole('button', { name: /ডাকা হয়েছে · \d+ সে\./ });
    expect(button).toBeDisabled();
    expect(await screen.findByText('ওয়েটারকে ডাকা হয়েছে')).toBeInTheDocument();
  });

  test('a 429 from the server shows the seconds left and disables the button', async () => {
    mockApi(calls({ 'POST /public/calls': apiError(429, 'RATE_LIMITED', { retryAfterSeconds: 42 }) }));
    renderCustomer();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    fireEvent.click(screen.getByRole('button', { name: 'ওয়েটার ডাকুন' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'ডাকুন' }));
    expect(await screen.findByText('ইতিমধ্যে ডাকা হয়েছে, 42 সেকেন্ড পরে আবার চেষ্টা করুন')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ডাকা হয়েছে · (42|41) সে\./ })).toBeDisabled();
  });

  test('a dead table token during a call ends the session with the scan-again card', async () => {
    mockApi(calls({ 'POST /public/calls': apiError(401, 'TABLE_TOKEN_INVALID') }));
    renderCustomer();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    fireEvent.click(screen.getByRole('button', { name: 'ওয়েটার ডাকুন' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'ডাকুন' }));
    expect(await screen.findByText('এই QR কোডটি কাজ করছে না')).toBeInTheDocument();
    expect(sessionStorage.getItem(`rq.table.${SLUG}.${QR}`)).toBeNull();
  });
});
