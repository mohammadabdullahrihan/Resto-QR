import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { apiError, mockApi } from './helpers/render.jsx';
import { BASE, QR, SLUG, TOKEN, customerOrder, entryBody, renderCustomer, resetCustomer } from './customerHarness.jsx';
import { useCartStore } from '../src/stores/cartStore.js';

// The live socket is its own chunk in the app; here a fake lets the tests drive "connected / down / event".
const live = vi.hoisted(() => ({ handlers: null, closed: false, fail: false }));
vi.mock('../src/features/customer/liveOrder.js', () => ({
  connectTable: (token, handlers) => {
    live.handlers = { ...handlers, token };
    live.closed = false;
    return () => {
      live.closed = true;
    };
  },
}));

const ENTRY = 'GET /public/r/:slug/t/:qr';
const ORDER = 'GET /public/orders/:id';
const URL_O1 = `${BASE}/order/o1`;

const api = (order, over = {}) => mockApi({ [ENTRY]: entryBody({ sessionToken: null }), [ORDER]: () => ({ order: typeof order === 'function' ? order() : order }), ...over });

beforeEach(() => {
  resetCustomer();
  live.handlers = null;
  sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
});
afterEach(() => vi.useRealTimers());

describe('C4 tracking', () => {
  test('placed: headline, timeline, items, server totals, cancel and bill buttons', async () => {
    api(customerOrder());
    renderCustomer(URL_O1);
    expect(await screen.findByText('ওয়েটার যাচাই করছেন')).toBeInTheDocument();
    expect(screen.getByText('অর্ডার #12')).toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: 'অর্ডারের অগ্রগতি' })).getAllByRole('listitem');
    expect(steps[0]).toHaveTextContent('সম্পন্ন'); // done / pending are spoken, not only drawn as icons
    expect(steps[1]).toHaveTextContent('বাকি');
    expect(screen.getByText('কাচ্চি বিরিয়ানি')).toBeInTheDocument();
    expect(screen.getByText('৳575')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'বাতিল করুন' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'বিল চাই' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'আরও অর্ডার' })).toHaveAttribute('href', BASE);
  });

  test('a dish with a photo on the live menu shows it beside its order line; one without gets a plain disc', async () => {
    const item = { name: 'লাচ্ছি', variant: null, unitPrice: 8000, qty: 1, note: null, lineTotal: 8000, status: 'pending' };
    api(customerOrder({ items: [item, { ...item, name: 'কাচ্চি বিরিয়ানি' }] }));
    renderCustomer(URL_O1);
    const lassi = (await screen.findByText('লাচ্ছি')).closest('li');
    expect(lassi.querySelector('img')).toHaveAttribute('src', expect.stringContaining('lassi.jpg'));
    expect(lassi).toHaveTextContent('1×');
    expect(screen.getByText('কাচ্চি বিরিয়ানি').closest('li').querySelector('img')).toBeNull(); // no photo on that menu item
  });

  test('the status card shows a stack of the dishes (photo or plate tile) and, when the order was rejected, a way to call the waiter', async () => {
    api(customerOrder());
    const first = renderCustomer(URL_O1);
    const hero = (await screen.findByText('ওয়েটার যাচাই করছেন')).closest('section');
    expect(hero.querySelectorAll('[aria-hidden="true"] > span').length).toBeGreaterThan(0); // one plate per line, decorative
    first.unmount();
    api(customerOrder({ status: 'rejected', rejectionReasonCode: 'out_of_stock' }));
    renderCustomer(URL_O1);
    expect(await screen.findByText('ওয়েটার অর্ডারটি নিতে পারেননি')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ওয়েটার ডাকুন' })).toBeInTheDocument();
  });

  test('a served meal ends on a tick (no pulsing "now" step) and the hero says so', async () => {
    api(customerOrder({ status: 'served', confirmedAt: '2026-12-19T06:01:00.000Z', preparingAt: '2026-12-19T06:02:00.000Z', readyAt: '2026-12-19T06:10:00.000Z', servedAt: '2026-12-19T06:12:00.000Z' }));
    renderCustomer(URL_O1);
    expect(await screen.findByText('পরিবেশিত', { selector: '[role="status"]' })).toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: 'অর্ডারের অগ্রগতি' })).getAllByRole('listitem');
    expect(steps.every((li) => !li.hasAttribute('aria-current'))).toBe(true);
    expect(steps.every((li) => li.textContent.includes('সম্পন্ন'))).toBe(true);
  });

  describe('ready-time estimate', () => {
    const minutesAgo = (n) => new Date(Date.now() - n * 60_000).toISOString();

    test('counts down from the waiter confirming, while the kitchen has the order', async () => {
      api(customerOrder({ status: 'preparing', etaMin: 20, confirmedAt: minutesAgo(5), preparingAt: minutesAgo(4) }));
      renderCustomer(URL_O1);
      expect(await screen.findByText('প্রায় 15 মিনিটে তৈরি হবে')).toBeInTheDocument();
    });

    test('says so plainly once the time is up, never 0 or a negative number', async () => {
      api(customerOrder({ status: 'confirmed', etaMin: 10, confirmedAt: minutesAgo(14) }));
      renderCustomer(URL_O1);
      expect(await screen.findByText('আর একটু সময় লাগছে। রান্নাঘর কাজ করছে।')).toBeInTheDocument();
      expect(screen.queryByText(/মিনিটে তৈরি হবে/)).not.toBeInTheDocument();
    });

    test('is not shown before the waiter confirms, after the food is ready, or when no dish has a prep time', async () => {
      for (const order of [customerOrder({ status: 'placed', etaMin: 20 }), customerOrder({ status: 'ready', etaMin: 20, confirmedAt: minutesAgo(3), readyAt: minutesAgo(1) }), customerOrder({ status: 'confirmed', etaMin: null, confirmedAt: minutesAgo(1) })]) {
        resetCustomer();
        sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
        api(order);
        const { unmount } = renderCustomer(URL_O1);
        await screen.findByRole('heading', { level: 1 });
        expect(screen.queryByText(/মিনিটে তৈরি হবে|আর একটু সময় লাগছে/)).not.toBeInTheDocument();
        unmount();
      }
    });
  });

  describe('guest feedback (D94)', () => {
    const FEEDBACK = 'POST /public/orders/:id/feedback';
    const served = () => customerOrder({ status: 'served', confirmedAt: '2026-12-19T06:01:00.000Z', servedAt: '2026-12-19T06:20:00.000Z' });

    test('a served order asks for stars; the comment box and Send appear only after a star is picked', async () => {
      api(served());
      renderCustomer(URL_O1);
      expect(await screen.findByText('খাবার কেমন লাগল?')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'পাঠান' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '4 স্টার' }));
      expect(screen.getByRole('button', { name: '4 স্টার' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: '5 স্টার' })).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByLabelText(/কিছু বলতে চাইলে লিখুন/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'পাঠান' })).toBeInTheDocument();
    });

    test('sends the stars and the words, then thanks the guest and does not ask again on a reload', async () => {
      const fetch = api(served(), { [FEEDBACK]: [201, { feedback: { id: 'f1', rating: 4, comment: 'ঝাল ঠিক ছিল', at: '2026-12-19T07:00:00.000Z' } }] });
      const { unmount } = renderCustomer(URL_O1);
      await screen.findByText('খাবার কেমন লাগল?');
      fireEvent.click(screen.getByRole('button', { name: '4 স্টার' }));
      fireEvent.change(screen.getByLabelText(/কিছু বলতে চাইলে লিখুন/), { target: { value: '  ঝাল ঠিক ছিল ' } });
      fireEvent.click(screen.getByRole('button', { name: 'পাঠান' }));
      expect(await screen.findByText('ধন্যবাদ! আপনার মতামত পৌঁছে গেছে।')).toBeInTheDocument();
      const call = fetch.calls(FEEDBACK)[0];
      expect(call.body).toEqual({ rating: 4, comment: 'ঝাল ঠিক ছিল' });
      expect(screen.getByRole('img', { name: 'আপনি ৫-এর মধ্যে 4 দিয়েছেন' })).toBeInTheDocument();
      unmount();

      api(served());
      renderCustomer(URL_O1);
      expect(await screen.findByText('ধন্যবাদ! আপনার মতামত পৌঁছে গেছে।')).toBeInTheDocument();
      expect(screen.queryByText('খাবার কেমন লাগল?')).not.toBeInTheDocument();
    });

    test('a rating without words sends no comment field at all', async () => {
      const fetch = api(served(), { [FEEDBACK]: [201, { feedback: { id: 'f1', rating: 5, comment: null, at: 'x' } }] });
      renderCustomer(URL_O1);
      await screen.findByText('খাবার কেমন লাগল?');
      fireEvent.click(screen.getByRole('button', { name: '5 স্টার' }));
      fireEvent.click(screen.getByRole('button', { name: 'পাঠান' }));
      await screen.findByText('ধন্যবাদ! আপনার মতামত পৌঁছে গেছে।');
      expect(fetch.calls(FEEDBACK)[0].body).toEqual({ rating: 5 });
    });

    test('a failure keeps what the guest typed and shows the reason; sending again works', async () => {
      let attempt = 0;
      api(served(), { [FEEDBACK]: () => (++attempt === 1 ? apiError(500, 'INTERNAL') : [201, { feedback: { id: 'f1', rating: 3, comment: 'hmm', at: 'x' } }]) });
      renderCustomer(URL_O1);
      await screen.findByText('খাবার কেমন লাগল?');
      fireEvent.click(screen.getByRole('button', { name: '3 স্টার' }));
      fireEvent.change(screen.getByLabelText(/কিছু বলতে চাইলে লিখুন/), { target: { value: 'hmm' } });
      fireEvent.click(screen.getByRole('button', { name: 'পাঠান' }));
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.getByLabelText(/কিছু বলতে চাইলে লিখুন/)).toHaveValue('hmm');
      fireEvent.click(screen.getByRole('button', { name: 'পাঠান' }));
      expect(await screen.findByText('ধন্যবাদ! আপনার মতামত পৌঁছে গেছে।')).toBeInTheDocument();
    });

    test('is not shown while the order is still being made, or after it was rejected or cancelled', async () => {
      for (const status of ['placed', 'confirmed', 'preparing', 'ready', 'rejected', 'cancelled']) {
        resetCustomer();
        sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
        api(customerOrder({ status }));
        const { unmount } = renderCustomer(URL_O1);
        await screen.findByRole('heading', { level: 1 });
        expect(screen.queryByText('খাবার কেমন লাগল?')).not.toBeInTheDocument();
        unmount();
      }
    });
  });

  test('explains each stage in plain words and marks the current step in the timeline', async () => {
    api(customerOrder());
    renderCustomer(URL_O1);
    expect(await screen.findByText(/ওয়েটার দেখে কনফার্ম করলেই অর্ডার রান্নাঘরে যাবে/)).toBeInTheDocument(); // why it is "waiting"
    const steps = within(screen.getByRole('list', { name: 'অর্ডারের অগ্রগতি' })).getAllByRole('listitem');
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    expect(steps[1]).not.toHaveAttribute('aria-current');
  });

  test('a rejected order has no timeline and no "what happens next" line, only the reason and the way back', async () => {
    api(customerOrder({ status: 'rejected', rejectionReasonCode: 'out_of_stock' }));
    renderCustomer(URL_O1);
    expect(await screen.findByText('ওয়েটার অর্ডারটি নিতে পারেননি')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'অর্ডারের অগ্রগতি' })).not.toBeInTheDocument();
    expect(screen.queryByText(/ওয়েটার দেখে কনফার্ম/)).not.toBeInTheDocument();
  });

  test('connects the live socket with the table token and closes it on leave', async () => {
    api(customerOrder());
    const { unmount } = renderCustomer(URL_O1);
    await screen.findByText('ওয়েটার যাচাই করছেন');
    await waitFor(() => expect(live.handlers).not.toBeNull());
    expect(live.handlers.token).toBe(TOKEN);
    unmount();
    expect(live.closed).toBe(true);
  });

  test('a live event refetches the order and the new status appears', async () => {
    let status = 'placed';
    api(() => customerOrder({ status }));
    renderCustomer(URL_O1);
    await screen.findByText('ওয়েটার যাচাই করছেন');
    await waitFor(() => expect(live.handlers).not.toBeNull());
    act(() => {
      live.handlers.onState('live');
    });

    status = 'confirmed';
    act(() => {
      live.handlers.onEvent({ id: 'o1', status: 'confirmed' });
    });
    expect(await screen.findByText('রান্নাঘরে পাঠানো হয়েছে', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'বাতিল করুন' })).not.toBeInTheDocument(); // only while placed
  });

  test('when the socket is down it says so and polls every 10 s; a live socket stops the polling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    let status = 'placed';
    const fetchMock = api(() => customerOrder({ status }));
    renderCustomer(URL_O1);
    await screen.findByText('ওয়েটার যাচাই করছেন');
    await waitFor(() => expect(live.handlers).not.toBeNull());
    act(() => {
      live.handlers.onState('down');
    });
    expect(screen.getByText('লাইভ আপডেট বন্ধ, রিফ্রেশ হচ্ছে')).toBeInTheDocument();

    status = 'preparing';
    await act(() => vi.advanceTimersByTimeAsync(10_500));
    expect(await screen.findByText('রান্না চলছে', { selector: 'p' })).toBeInTheDocument();

    act(() => {
      live.handlers.onState('live');
    });
    expect(screen.queryByText('লাইভ আপডেট বন্ধ, রিফ্রেশ হচ্ছে')).not.toBeInTheDocument();
    const before = fetchMock.calls(ORDER).length;
    await act(() => vi.advanceTimersByTimeAsync(25_000));
    expect(fetchMock.calls(ORDER)).toHaveLength(before);
  });

  test('cancel: confirm dialog, POST cancel, then the neutral cancelled card', async () => {
    const fetchMock = api(customerOrder(), { 'POST /public/orders/:id/cancel': { order: customerOrder({ status: 'cancelled', cancelledAt: '2026-12-19T06:01:00.000Z' }) } });
    renderCustomer(URL_O1);
    fireEvent.click(await screen.findByRole('button', { name: 'বাতিল করুন' }));
    const dialog = await screen.findByRole('dialog', { name: 'অর্ডার বাতিল করবেন?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'বাতিল করুন' }));
    expect(await screen.findByText('অর্ডার বাতিল হয়েছে', { selector: '[role="status"]' })).toBeInTheDocument(); // the headline
    expect(fetchMock.calls('POST /public/orders/:id/cancel')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'বাতিল করুন' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'বিল চাই' })).not.toBeInTheDocument();
  });

  test('cancel refused because the waiter already confirmed: message, and the screen shows the real status', async () => {
    let status = 'placed';
    api(() => customerOrder({ status }), {
      'POST /public/orders/:id/cancel': () => {
        status = 'confirmed';
        return apiError(409, 'ORDER_STATE_INVALID');
      },
    });
    renderCustomer(URL_O1);
    fireEvent.click(await screen.findByRole('button', { name: 'বাতিল করুন' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'বাতিল করুন' }));
    expect(await screen.findByText('অর্ডারের অবস্থা বদলে গেছে')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'বাতিল করুন' })).not.toBeInTheDocument());
  });

  test('rejected: red card with the reason and the waiter note; "order again" reloads the lines into the cart', async () => {
    api(customerOrder({ status: 'rejected', rejectionReasonCode: 'out_of_stock', rejectionNote: 'বিরিয়ানি শেষ', items: [
      { name: 'কাচ্চি বিরিয়ানি', variant: null, unitPrice: 25000, qty: 2, note: 'ঝাল কম', lineTotal: 50000, status: 'pending' },
      { name: 'তেহারি', variant: 'ফুল', unitPrice: 26000, qty: 1, note: null, lineTotal: 26000, status: 'pending' },
      { name: 'বন্ধ হওয়া আইটেম', variant: null, unitPrice: 100, qty: 1, note: null, lineTotal: 100, status: 'pending' },
    ] }));
    renderCustomer(URL_O1);
    expect(await screen.findByText('ওয়েটার অর্ডারটি নিতে পারেননি')).toBeInTheDocument();
    expect(screen.getByText('কিছু আইটেম এখন শেষ।')).toBeInTheDocument();
    expect(screen.getByText('বিরিয়ানি শেষ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'বাতিল করুন' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'কার্ট এডিট করে আবার অর্ডার দিন' }));
    expect(await screen.findByRole('heading', { name: 'আপনার কার্ট' })).toBeInTheDocument();
    expect(useCartStore.getState().lines).toMatchObject([
      { menuItemId: 'i1', qty: 2, note: 'ঝাল কম' },
      { menuItemId: 'i2', variantId: 'v2', qty: 1 },
    ]);
    expect(screen.getByText('১টি আইটেম এখন মেনুতে নেই, তাই কার্টে যোগ হয়নি'.replace('১', '1'))).toBeInTheDocument();
  });

  test('a reason code we do not know falls back to the generic text', async () => {
    api(customerOrder({ status: 'rejected', rejectionReasonCode: 'something_new' }));
    renderCustomer(URL_O1);
    expect(await screen.findByText('অন্য কোনো কারণে অর্ডারটি নেওয়া যায়নি।')).toBeInTheDocument();
  });

  test('served: the bill button asks for the bill and shows the cooldown', async () => {
    const fetchMock = api(customerOrder({ status: 'served', servedAt: '2026-12-19T06:30:00.000Z' }), { 'POST /public/calls': [201, { call: { id: 'k1', type: 'bill', at: 'now' } }] });
    renderCustomer(URL_O1);
    fireEvent.click(await screen.findByRole('button', { name: 'বিল চাই' }));
    await waitFor(() => expect(fetchMock.calls('POST /public/calls')).toHaveLength(1));
    expect(fetchMock.calls('POST /public/calls')[0].body).toEqual({ type: 'bill' });
    expect(await screen.findByRole('button', { name: /অনুরোধ হয়েছে · \d+ সে\./ })).toBeDisabled();
  });

  test('another table\'s or unknown order: friendly not-found with a way back', async () => {
    api(null, { [ORDER]: apiError(404, 'NOT_FOUND') });
    renderCustomer(`${BASE}/order/zzz`);
    expect(await screen.findByText('অর্ডারটি পাওয়া যায়নি')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'মেনুতে ফিরুন' }).length).toBeGreaterThan(0);
  });

  test('a server error on first load offers retry', async () => {
    let n = 0;
    api(null, { [ORDER]: () => (n++ === 0 ? apiError(500, 'INTERNAL') : { order: customerOrder() }) });
    renderCustomer(URL_O1);
    fireEvent.click(await screen.findByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByText('ওয়েটার যাচাই করছেন')).toBeInTheDocument();
  });

  test('a dead table token shows the scan-again card', async () => {
    api(null, { [ORDER]: apiError(401, 'TABLE_TOKEN_INVALID') });
    renderCustomer(URL_O1);
    expect(await screen.findByText('এই QR কোডটি কাজ করছে না')).toBeInTheDocument();
  });
});
