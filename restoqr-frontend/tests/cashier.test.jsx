import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import CashierHome from '../src/features/cashier/CashierHome.jsx';
import SessionPage from '../src/features/cashier/SessionPage.jsx';
import { cashierRoutes } from '../src/features/cashier/routes.jsx';
import { queryClient } from '../src/lib/queryClient.js';
import { useAuthStore } from '../src/stores/authStore.js';
import { ToastViewport } from '../src/components/ui/index.js';
import { apiError, mockApi, renderScreen } from './helpers/render.jsx';

vi.setConfig({ testTimeout: 20_000 }); // first test of a file also loads the area's strings

const cashier = { role: 'cashier' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();

const line = { id: 'i1', menuItemId: 'm1', name: 'বিরিয়ানি', variant: null, unitPrice: 10000, qty: 2, note: null, lineTotal: 20000, status: 'ready' };
const order = (id, no, status, extra = {}) => ({
  id,
  orderNo: no,
  status,
  billable: !['placed', 'cancelled', 'rejected', 'paid'].includes(status),
  items: [{ ...line, id: `${id}-i1` }],
  subtotal: 20000,
  vat: 1000,
  serviceCharge: 500,
  discount: 0,
  total: 21500,
  vatPercent: 5,
  serviceChargePercent: 2.5,
  ...extra,
});
const sessionBody = (orders, { status = 'billing', due = orders.filter((o) => o.billable) } = {}) => ({
  session: { id: 's1', tableId: 't1', tableLabel: 'T5', status, openedAt: ago(30), closedAt: null },
  bill: {
    orders,
    subtotal: due.reduce((n, o) => n + o.subtotal, 0),
    vat: due.reduce((n, o) => n + o.vat, 0),
    serviceCharge: due.reduce((n, o) => n + o.serviceCharge, 0),
    discount: 0,
    total: due.reduce((n, o) => n + o.total, 0),
    paid: orders.filter((o) => o.status === 'paid').reduce((n, o) => n + o.total, 0),
    unservedCount: due.filter((o) => o.status !== 'served').length,
  },
});
const RESTAURANT = { restaurant: { name: 'ডেমো রেস্টুরেন্ট', vatPercent: 5, serviceChargePercent: 2.5 } };
const payment = (extra = {}) => ({
  id: 'p1',
  sessionId: 's1',
  orderIds: ['o1'],
  method: 'cash',
  amount: 21500,
  tendered: 30000,
  change: 8500,
  trxId: null,
  refundedAmount: 0,
  receivedBy: 'u1',
  paidAt: new Date().toISOString(),
  ...extra,
});

const openSession = (props = {}) => renderScreen(<SessionPage />, { path: '/staff/cashier/sessions/:id', route: '/staff/cashier/sessions/s1', user: cashier, ...props });

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  queryClient.clear();
  vi.restoreAllMocks();
});

describe('X1 open tables', () => {
  const sessions = [
    { id: 's1', tableId: 't1', tableLabel: 'T5', status: 'billing', openedAt: ago(40), orderCount: 2, runningTotal: 43000 },
    { id: 's2', tableId: 't2', tableLabel: 'T9', status: 'open', openedAt: ago(5), orderCount: 1, runningTotal: 21500 },
  ];

  test('lists tables with orders, running total and a link to the bill; search narrows by table', async () => {
    mockApi({ 'GET /sessions': { items: sessions } });
    renderScreen(<CashierHome />, { user: cashier });
    const link = await screen.findByRole('link', { name: /T5/ });
    expect(link).toHaveAttribute('href', '/staff/cashier/sessions/s1');
    expect(link).toHaveTextContent('৳430');
    expect(link).toHaveTextContent('2টি অর্ডার');
    expect(screen.getByRole('link', { name: /T9/ })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('টেবিল খুঁজুন'), { target: { value: 't9' } });
    expect(screen.queryByRole('link', { name: /T5/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('টেবিল খুঁজুন'), { target: { value: 'zzz' } });
    expect(await screen.findByText('কিছু পাওয়া যায়নি')).toBeInTheDocument();
  });

  test('empty state', async () => {
    mockApi({ 'GET /sessions': { items: [] } });
    renderScreen(<CashierHome />, { user: cashier });
    expect(await screen.findByText('কোনো খোলা টেবিল নেই')).toBeInTheDocument();
  });

  test('error with retry', async () => {
    let fail = true;
    mockApi({ 'GET /sessions': () => (fail ? apiError(500, 'INTERNAL') : { items: sessions }) });
    renderScreen(<CashierHome />, { user: cashier });
    expect(await screen.findByRole('alert')).toHaveTextContent('কিছু একটা ভুল হয়েছে');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByRole('link', { name: /T5/ })).toBeInTheDocument();
  });

  test('offline: says billing needs the internet but keeps the list', async () => {
    mockApi({ 'GET /sessions': { items: sessions } });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderScreen(<CashierHome />, { user: cashier });
    expect(await screen.findByText('বিলিং-এর জন্য ইন্টারনেট দরকার')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /T5/ })).toBeInTheDocument();
  });
});

describe('X2 bill and payment', () => {
  test('opens the bill (POST /bill) and shows the server totals; unserved orders are flagged and cannot be paid', async () => {
    const orders = [order('o1', 7, 'served'), order('o2', 8, 'preparing'), order('o3', 9, 'placed')];
    const api = mockApi({
      'GET /sessions/s1': sessionBody(orders),
      'POST /sessions/s1/bill': sessionBody(orders),
      'GET /restaurant': RESTAURANT,
    });
    openSession();
    expect(await screen.findByRole('heading', { name: /T5/ })).toBeInTheDocument();
    await waitFor(() => expect(api.calls('POST /sessions/s1/bill')).toHaveLength(1));

    const totals = screen.getByRole('region', { name: 'বিলের হিসাব' });
    expect(totals).toHaveTextContent('৳430'); // two accepted orders: 2 x 21500, from the server
    expect(totals).toHaveTextContent('ভ্যাট (5%)');
    expect(screen.getByText('এখনো পরিবেশিত হয়নি')).toBeInTheDocument();
    expect(screen.getByText('বিলে ধরা হয়নি')).toBeInTheDocument();
    expect(screen.getByText(/১টি অর্ডার এখনো পরিবেশিত হয়নি|1টি অর্ডার এখনো পরিবেশিত হয়নি/)).toBeInTheDocument();
    // Only the served order has a pay checkbox, and the amount to collect is just that order.
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'পেমেন্ট নিন' }).closest('form')).toHaveTextContent('৳215');
  });

  test('cash: change is shown, the request has no amount and carries a UUID idempotency key; the table closes and the bill can be printed', async () => {
    let paid = false;
    const served = order('o1', 7, 'served');
    const api = mockApi({
      'GET /sessions/s1': () => sessionBody(paid ? [order('o1', 7, 'paid')] : [served], paid ? { status: 'closed', due: [] } : {}),
      'POST /sessions/s1/bill': sessionBody([served]),
      'GET /restaurant': RESTAURANT,
      'POST /payments': () => {
        paid = true;
        return [201, { payment: payment(), orders: [{ id: 'o1', status: 'paid', paidAt: new Date().toISOString() }], session: { id: 's1', status: 'closed' } }];
      },
    });
    window.print = vi.fn();
    openSession();

    const submit = await screen.findByRole('button', { name: 'পেমেন্ট নিন' });
    expect(submit).toBeDisabled(); // cash not entered yet
    fireEvent.change(screen.getByLabelText('ক্যাশ নেওয়া হয়েছে'), { target: { value: '100' } });
    expect(await screen.findByText('বিলের চেয়ে কম টাকা')).toBeInTheDocument();
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText('ক্যাশ নেওয়া হয়েছে'), { target: { value: '300' } });
    expect(screen.getByRole('status')).toHaveTextContent('৳85'); // 300 - 215
    fireEvent.click(submit);

    await waitFor(() => expect(api.calls('POST /payments')).toHaveLength(1));
    const body = api.calls('POST /payments')[0].body;
    expect(body).toMatchObject({ sessionId: 's1', orderIds: ['o1'], method: 'cash', tendered: 30000 });
    expect(body).not.toHaveProperty('amount');
    expect(body.idempotencyKey).toMatch(UUID);

    expect(await screen.findAllByText('পেমেন্ট নেওয়া হয়েছে')).not.toHaveLength(0);
    expect(await screen.findByRole('link', { name: 'টেবিলের তালিকায় ফিরুন' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'বিল প্রিন্ট' })[0]);
    expect(window.print).toHaveBeenCalled();
    // The printable bill exists in the page (hidden on screen) and says how it was paid.
    const printed = document.querySelector('[data-print-bill]');
    expect(printed).toHaveTextContent('ডেমো রেস্টুরেন্ট');
    expect(printed).toHaveTextContent('ক্যাশ');
  });

  test('a lost answer: retrying the SAME payment reuses the key; a different payment gets a new one', async () => {
    let fail = true;
    const served = order('o1', 7, 'served');
    const api = mockApi({
      'GET /sessions/s1': sessionBody([served]),
      'POST /sessions/s1/bill': sessionBody([served]),
      'GET /restaurant': RESTAURANT,
      'POST /payments': () => {
        if (fail) throw new Error('offline');
        return [201, { payment: payment(), orders: [{ id: 'o1', status: 'paid' }], session: { id: 's1', status: 'closed' } }];
      },
    });
    openSession();
    await screen.findByRole('button', { name: 'পেমেন্ট নিন' });
    fireEvent.click(screen.getByRole('button', { name: 'ঠিক টাকা' }));
    fireEvent.click(screen.getByRole('button', { name: 'পেমেন্ট নিন' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ইন্টারনেট সংযোগ নেই');

    fireEvent.click(screen.getByRole('button', { name: 'পেমেন্ট নিন' }));
    await waitFor(() => expect(api.calls('POST /payments')).toHaveLength(2));
    const [first, second] = api.calls('POST /payments').map((c) => c.body.idempotencyKey);
    expect(second).toBe(first);

    // Change the cash amount: that is a different payment.
    fireEvent.change(screen.getByLabelText('ক্যাশ নেওয়া হয়েছে'), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'পেমেন্ট নিন' }));
    await waitFor(() => expect(api.calls('POST /payments')).toHaveLength(3));
    expect(api.calls('POST /payments')[2].body.idempotencyKey).not.toBe(first);
    fail = false;
  });

  test('the pay button is disabled and busy while the request is in flight (no double submit)', async () => {
    let release;
    const served = order('o1', 7, 'served');
    const api = mockApi({
      'GET /sessions/s1': sessionBody([served]),
      'POST /sessions/s1/bill': sessionBody([served]),
      'GET /restaurant': RESTAURANT,
      'POST /payments': () => new Promise((resolve) => (release = () => resolve([201, { payment: payment(), orders: [{ id: 'o1', status: 'paid' }], session: { id: 's1', status: 'closed' } }]))),
    });
    openSession();
    await screen.findByRole('button', { name: 'পেমেন্ট নিন' });
    fireEvent.click(screen.getByRole('button', { name: 'ঠিক টাকা' }));
    const submit = screen.getByRole('button', { name: 'পেমেন্ট নিন' });
    fireEvent.click(submit);
    await waitFor(() => expect(submit).toBeDisabled());
    fireEvent.click(submit);
    fireEvent.submit(submit.closest('form'));
    release();
    await waitFor(() => expect(screen.getAllByText('পেমেন্ট নেওয়া হয়েছে').length).toBeGreaterThan(0));
    expect(api.calls('POST /payments')).toHaveLength(1);
  });

  test('labels: cash is "ক্যাশ", "নগদ" only ever means Nagad', async () => {
    const served = order('o1', 7, 'served');
    mockApi({ 'GET /sessions/s1': sessionBody([served]), 'POST /sessions/s1/bill': sessionBody([served]), 'GET /restaurant': RESTAURANT });
    openSession();
    const group = (await screen.findByText('পেমেন্টের ধরন')).closest('fieldset');
    expect(within(group).getByRole('radio', { name: 'ক্যাশ' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'বিকাশ' })).toBeInTheDocument();
    expect(within(group).getByRole('radio', { name: 'নগদ (Nagad)' })).toBeInTheDocument();
    expect(within(group).getByRole('radio', { name: 'কার্ড' })).toBeInTheDocument();
    expect(within(group).queryByRole('radio', { name: 'নগদ' })).not.toBeInTheDocument();
  });

  test('bKash: the TrxID is upper-cased and validated (8-12 letters/digits) before the button enables; a used TrxID is a field error', async () => {
    const served = order('o1', 7, 'served');
    const api = mockApi({
      'GET /sessions/s1': sessionBody([served]),
      'POST /sessions/s1/bill': sessionBody([served]),
      'GET /restaurant': RESTAURANT,
      'POST /payments': apiError(409, 'DUPLICATE', { field: 'trxId' }),
    });
    openSession();
    fireEvent.click(await screen.findByRole('radio', { name: 'বিকাশ' }));
    const input = screen.getByLabelText('TrxID');
    const submit = screen.getByRole('button', { name: 'পেমেন্ট নিন' });
    fireEvent.change(input, { target: { value: 'abc12' } });
    expect(input).toHaveValue('ABC12');
    expect(submit).toBeDisabled();
    expect(screen.getByText('TrxID ৮–১২টি ইংরেজি অক্ষর বা সংখ্যা হতে হবে')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'ab-c1 2345xyz999' } });
    expect(input).toHaveValue('ABC12345XYZ9'); // symbols dropped, capped at 12
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    expect(await screen.findByText('এই TrxID আগেই ব্যবহার হয়েছে')).toBeInTheDocument();
    expect(api.calls('POST /payments')[0].body).toMatchObject({ method: 'bkash', trxId: 'ABC12345XYZ9' });
    expect(api.calls('POST /payments')[0].body).not.toHaveProperty('tendered');
    expect(input).toHaveValue('ABC12345XYZ9'); // the form stays filled
  });

  test('another cashier paid it first: the server says ORDER_STATE_INVALID, we toast and reload the bill', async () => {
    const served = order('o1', 7, 'served');
    let reads = 0;
    mockApi({
      'GET /sessions/s1': () => (reads++, sessionBody([served])),
      'POST /sessions/s1/bill': sessionBody([served]),
      'GET /restaurant': RESTAURANT,
      'POST /payments': apiError(409, 'ORDER_STATE_INVALID', { orderIds: ['o1'] }),
    });
    openSession();
    await screen.findByRole('button', { name: 'পেমেন্ট নিন' });
    const before = reads;
    fireEvent.click(screen.getByRole('button', { name: 'ঠিক টাকা' }));
    fireEvent.click(screen.getByRole('button', { name: 'পেমেন্ট নিন' }));
    expect(await screen.findByText('অর্ডারের অবস্থা বদলে গেছে')).toBeInTheDocument();
    await waitFor(() => expect(reads).toBeGreaterThan(before));
  });

  test('a closed session on opening: toast and nothing is billed', async () => {
    mockApi({ 'GET /sessions/s1': sessionBody([order('o1', 7, 'paid')], { status: 'closed', due: [] }), 'POST /sessions/s1/bill': apiError(409, 'SESSION_CLOSED'), 'GET /restaurant': RESTAURANT });
    openSession();
    expect(await screen.findByText('টেবিলের সেশন বন্ধ হয়ে গেছে')).toBeInTheDocument();
  });

  test('NOTHING_TO_BILL keeps the orders visible and explains why there is nothing to collect', async () => {
    const placed = order('o1', 7, 'placed');
    mockApi({ 'GET /sessions/s1': sessionBody([placed], { status: 'open', due: [] }), 'POST /sessions/s1/bill': apiError(409, 'NOTHING_TO_BILL'), 'GET /restaurant': RESTAURANT });
    openSession();
    expect(await screen.findByText('বিল করার মতো কনফার্ম করা অর্ডার নেই')).toBeInTheDocument();
    expect(screen.getByText('অর্ডার #7')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'পেমেন্ট নিন' })).not.toBeInTheDocument();
  });

  test('a failed load shows the message with retry and a way back', async () => {
    mockApi({ 'GET /sessions/s1': apiError(404, 'NOT_FOUND'), 'POST /sessions/s1/bill': apiError(404, 'NOT_FOUND'), 'GET /restaurant': RESTAURANT });
    openSession();
    expect(await screen.findByRole('alert')).toHaveTextContent('পাওয়া যায়নি');
    expect(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'টেবিলের তালিকা' })).toBeInTheDocument();
  });

  test('offline: the screen is read-only (pay is disabled) with the billing banner', async () => {
    const served = order('o1', 7, 'served');
    mockApi({ 'GET /sessions/s1': sessionBody([served]), 'POST /sessions/s1/bill': sessionBody([served]), 'GET /restaurant': RESTAURANT });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    openSession();
    const submit = await screen.findByRole('button', { name: 'পেমেন্ট নিন' });
    expect(submit).toBeDisabled();
    expect(screen.getAllByText('বিলিং-এর জন্য ইন্টারনেট দরকার').length).toBeGreaterThan(0);
  });
});

describe('X2 refunds', () => {
  async function paidSession() {
    let paid = false;
    let refunds = [];
    const served = order('o1', 7, 'served');
    const api = mockApi({
      'GET /sessions/s1': () => sessionBody(paid ? [order('o1', 7, 'paid')] : [served], paid ? { status: 'closed', due: [] } : {}),
      'POST /sessions/s1/bill': sessionBody([served]),
      'GET /restaurant': RESTAURANT,
      'POST /payments': () => {
        paid = true;
        return [201, { payment: payment(), orders: [{ id: 'o1', status: 'paid' }], session: { id: 's1', status: 'closed' } }];
      },
      'GET /refunds': () => ({ items: refunds, nextCursor: null }),
      'POST /refunds': (_u, _i, body) => {
        refunds = [{ id: 'r1', paymentId: 'p1', orderId: 'o1', amount: body.amount, reasonCode: body.reasonCode, status: 'requested' }];
        return [201, { refund: refunds[0] }];
      },
      'GET /refunds/approvers': { items: [{ id: 'm1', name: 'রহিম', role: 'manager' }] },
      'PATCH /refunds/r1/approve': () => {
        refunds = refunds.map((r) => ({ ...r, status: 'approved' }));
        return { refund: refunds[0] };
      },
    });
    openSession();
    await screen.findByRole('button', { name: 'পেমেন্ট নিন' });
    fireEvent.click(screen.getByRole('button', { name: 'ঠিক টাকা' }));
    fireEvent.click(screen.getByRole('button', { name: 'পেমেন্ট নিন' }));
    return { api, ask: await screen.findByRole('button', { name: 'অর্ডার #7 এর রিফান্ড চাই' }) };
  }
  const press = (root, ...digits) => digits.forEach((d) => fireEvent.click(within(root).getByRole('button', { name: d })));

  test('request a refund for a paid order, see it waiting, then approve it with a manager PIN', async () => {
    const { api, ask } = await paidSession();
    fireEvent.click(ask);
    const dialog = await screen.findByRole('dialog', { name: 'রিফান্ডের অনুরোধ' });
    expect(within(dialog).getByLabelText('রিফান্ডের পরিমাণ (টাকা)')).toHaveValue('215.00');
    fireEvent.change(within(dialog).getByLabelText('রিফান্ডের পরিমাণ (টাকা)'), { target: { value: '50' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'অনুরোধ পাঠান' }));

    await waitFor(() => expect(api.calls('POST /refunds')).toHaveLength(1));
    expect(api.calls('POST /refunds')[0].body).toEqual({ paymentId: 'p1', orderId: 'o1', amount: 5000, reasonCode: 'wrong_item' });
    expect(await screen.findByText('ম্যানেজারের অনুমোদনের অপেক্ষায়')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'ম্যানেজার পিন' }));
    const modal = await screen.findByRole('dialog', { name: 'রিফান্ড অনুমোদন' });
    await within(modal).findByRole('combobox');
    press(modal, '1', '2', '3', '4');
    fireEvent.click(within(modal).getByRole('button', { name: 'ম্যানেজার পিন' }));
    await waitFor(() => expect(api.calls('PATCH /refunds/r1/approve')).toHaveLength(1));
    expect(api.calls('PATCH /refunds/r1/approve')[0].body).toEqual({ approverId: 'm1', pin: '1234' });
    expect(await screen.findByText('অনুমোদিত')).toBeInTheDocument();
  });

  test('the reason "other" needs a note; over-refund refills the maximum from the server', async () => {
    const { ask } = await paidSession();
    fireEvent.click(ask);
    const dialog = await screen.findByRole('dialog', { name: 'রিফান্ডের অনুরোধ' });
    fireEvent.change(within(dialog).getByLabelText('কারণ'), { target: { value: 'other' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'অনুরোধ পাঠান' }));
    expect(await within(dialog).findByText('কারণ ‘অন্যান্য’ হলে নোট লিখুন')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('নোট (আবশ্যক)'), { target: { value: 'ঠান্ডা' } });
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ error: { code: 'OVER_REFUND', message: 'x', details: { remaining: 1200 } } }), { status: 409, headers: { 'Content-Type': 'application/json' } }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'অনুরোধ পাঠান' }));
    expect(await within(dialog).findByText('পেমেন্টের অবশিষ্টের চেয়ে বেশি')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('রিফান্ডের পরিমাণ (টাকা)')).toHaveValue('12.00');
  });

  test('the approval modal shows SELF_APPROVAL and a wrong PIN, and keeps itself open', { timeout: 20_000 }, async () => {
    const { api, ask } = await paidSession();
    fireEvent.click(ask);
    const dialog = await screen.findByRole('dialog', { name: 'রিফান্ডের অনুরোধ' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'অনুরোধ পাঠান' }));
    await screen.findByText('ম্যানেজারের অনুমোদনের অপেক্ষায়');
    fireEvent.click(screen.getByRole('button', { name: 'ম্যানেজার পিন' }));
    const modal = await screen.findByRole('dialog', { name: 'রিফান্ড অনুমোদন' });
    await within(modal).findByRole('combobox');

    // NOTE: a 401 makes lib/api.js refresh the session and send the request again (see the report), so the same
    // answer is returned to the retry; `step` selects which answer this click should get.
    const answers = [apiError(403, 'SELF_APPROVAL'), apiError(401, 'INVALID_CREDENTIALS'), apiError(429, 'PIN_LOCKED')];
    let step = 0;
    const fetchWas = globalThis.fetch;
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    globalThis.fetch = vi.fn(async (input, init) => {
      if (String(input).includes('/auth/refresh')) return reply(200, { accessToken: 't2', user: { id: 'u', name: 'X', role: 'cashier' } });
      if (String(input).includes('/approve')) return reply(...answers[step]);
      return fetchWas(input, init);
    });
    for (const message of ['নিজের অনুরোধ নিজে অনুমোদন করা যায় না', 'ইমেইল/পাসওয়ার্ড বা পিন ভুল', 'পিন সাময়িকভাবে লক, ৫ মিনিট পরে চেষ্টা করুন']) {
      press(modal, '1', '2', '3', '4');
      fireEvent.click(within(modal).getByRole('button', { name: 'ম্যানেজার পিন' }));
      expect(await within(modal).findByText(message)).toBeInTheDocument();
      step += 1;
    }
    expect(screen.getByRole('dialog', { name: 'রিফান্ড অনুমোদন' })).toBeInTheDocument();
    expect(api.calls('PATCH /refunds/r1/approve')).toHaveLength(0);
  });
});

describe('cashier route gating', () => {
  function visit(user) {
    mockApi({ 'GET /sessions': { items: [] } });
    useAuthStore.setState({ user: { id: 'u', name: 'X', ...user }, accessToken: 't', status: 'authenticated', limited: null });
    const router = createMemoryRouter([{ path: '/staff/waiter', element: <p>waiter home</p> }, { path: '/staff/kitchen', element: <p>kitchen home</p> }, ...cashierRoutes], { initialEntries: ['/staff/cashier'] });
    return render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <ToastViewport />
      </QueryClientProvider>,
    );
  }

  test.each(['cashier', 'manager', 'owner'])('%s may open the cashier screen', async (role) => {
    visit({ role });
    expect(await screen.findByText('কোনো খোলা টেবিল নেই')).toBeInTheDocument();
  });

  test.each(['waiter', 'kitchen'])('%s is sent back to their own home', async (role) => {
    visit({ role });
    expect(await screen.findByText(`${role} home`)).toBeInTheDocument();
    expect(screen.queryByText('কোনো খোলা টেবিল নেই')).not.toBeInTheDocument();
  });
});
