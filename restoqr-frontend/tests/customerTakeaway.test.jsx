import { screen, within } from '@testing-library/react';
import { mockApi } from './helpers/render.jsx';
import { BASE, QR, SLUG, TOKEN, customerOrder, entryBody, renderCustomer, resetCustomer } from './customerHarness.jsx';

// D98: the restaurant's takeaway link opens the same menu, but it is a counter, not a table: no waiter to call, no bill to ask for,
// the order's number is the guest's ticket, money is paid at the counter, and nothing is shared live with other guests.
const live = vi.hoisted(() => ({ connected: false }));
vi.mock('../src/features/customer/liveOrder.js', () => ({
  connectTable: () => {
    live.connected = true;
    return () => {};
  },
}));

const ENTRY = 'GET /public/r/:slug/t/:qr';
const ORDER = 'GET /public/orders/:id';
const takeaway = () => ({ ...entryBody({ sessionToken: null }), table: { id: 't9', label: 'টেকঅ্যাওয়ে', section: null, kind: 'takeaway' } });
const dine = () => entryBody({ sessionToken: null });
const api = (entry, order) => mockApi({ [ENTRY]: entry, ...(order && { [ORDER]: () => ({ order }) }) });

beforeEach(() => {
  resetCustomer();
  live.connected = false;
  sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
});

describe('the takeaway menu', () => {
  test('the header says takeaway (not a table number) and there is no waiter to call', async () => {
    api(takeaway());
    renderCustomer(BASE);
    expect(await screen.findByText('টেকঅ্যাওয়ে')).toBeInTheDocument();
    expect(screen.queryByText(/টেবিল/)).not.toBeInTheDocument();
    await screen.findByText('কাচ্চি বিরিয়ানি');
    await new Promise((r) => setTimeout(r, 300)); // long enough for the call button's chunk to have appeared, as it does on a table
    expect(screen.queryByRole('button', { name: /ওয়েটার/ })).not.toBeInTheDocument();
  });

  test('a dining table still shows its number and the waiter button', async () => {
    api(dine());
    renderCustomer(BASE);
    expect(await screen.findByText('টেবিল 5')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /ওয়েটার/ })).toBeInTheDocument(); // its own chunk, so it arrives a moment later
  });
});

describe('the visitor id of the takeaway link', () => {
  const VISITOR = 'Vx3kQ9mT2pLw8RfZaB7nYc';

  test('the id the server gives is kept on the phone (not in the session tab) and never stored in the menu copy', async () => {
    mockApi({ [ENTRY]: { ...takeaway(), sessionToken: 'fresh', visitor: VISITOR } });
    sessionStorage.clear();
    renderCustomer(BASE);
    await screen.findByText('টেকঅ্যাওয়ে');
    expect(localStorage.getItem(`rq.visitor.${SLUG}.${QR}`)).toBe(VISITOR);
    expect(sessionStorage.getItem(`rq.visitor.${SLUG}.${QR}`)).toBeNull();
    expect(localStorage.getItem(`rq.menu.${SLUG}.${QR}`)).not.toContain(VISITOR);
  });

  test('on the next visit the phone sends it back, so a new tab is still the same guest', async () => {
    localStorage.setItem(`rq.visitor.${SLUG}.${QR}`, VISITOR);
    sessionStorage.clear(); // the tab was closed
    const fetch = mockApi({ [ENTRY]: { ...takeaway(), sessionToken: 'fresh', visitor: VISITOR } });
    renderCustomer(BASE);
    await screen.findByText('টেকঅ্যাওয়ে');
    expect(fetch.calls(ENTRY)[0].query).toEqual({ visitor: VISITOR });
  });

  test('a dining table never stores or sends one', async () => {
    const fetch = mockApi({ [ENTRY]: dine() });
    renderCustomer(BASE);
    await screen.findByText('টেবিল 5');
    expect(fetch.calls(ENTRY)[0].query ?? {}).toEqual({});
    expect(localStorage.getItem(`rq.visitor.${SLUG}.${QR}`)).toBeNull();
  });
});

describe('the takeaway cart', () => {
  test('says no money now: the counter takes it', async () => {
    localStorage.setItem('rq.cart.t9', JSON.stringify({ lines: [{ id: 'l1', menuItemId: 'i1', variantId: null, qty: 1, note: '', name: 'কাচ্চি বিরিয়ানি' }], tableNote: '', attempt: null }));
    api(takeaway());
    renderCustomer(`${BASE}/cart`);
    expect(await screen.findByText(/টাকা এখন লাগবে না/)).toBeInTheDocument();
  });

  test('a table cart does not say it', async () => {
    localStorage.setItem('rq.cart.t1', JSON.stringify({ lines: [{ id: 'l1', menuItemId: 'i1', variantId: null, qty: 1, note: '', name: 'কাচ্চি বিরিয়ানি' }], tableNote: '', attempt: null }));
    api(dine());
    renderCustomer(`${BASE}/cart`);
    await screen.findByText('কাচ্চি বিরিয়ানি');
    expect(screen.queryByText(/টাকা এখন লাগবে না/)).not.toBeInTheDocument();
  });
});

describe('the takeaway order page', () => {
  test('placed: the order number is the ticket, the counter is checking, no bill button, no live socket', async () => {
    api(takeaway(), customerOrder({ status: 'placed' }));
    renderCustomer(`${BASE}/order/o1`);
    expect(await screen.findByText('কাউন্টারের কর্মী যাচাই করছেন')).toBeInTheDocument();
    const ticket = screen.getByText('আপনার অর্ডার নম্বর').closest('section');
    expect(within(ticket).getByText('#12')).toBeInTheDocument();
    expect(ticket).toHaveTextContent('টাকা সেখানেই দিতে হবে');
    expect(screen.queryByRole('button', { name: 'বিল চাই' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'বাতিল করুন' })).toBeInTheDocument(); // the guest may still cancel before it is accepted
    expect(live.connected).toBe(false);
  });

  test('cooking keeps the ordinary words; served says pick it up at the counter', async () => {
    api(takeaway(), customerOrder({ status: 'preparing' }));
    const first = renderCustomer(`${BASE}/order/o1`);
    expect(await screen.findByText('রান্না চলছে', { selector: 'p' })).toBeInTheDocument();
    first.unmount();
    resetCustomer();
    sessionStorage.setItem(`rq.table.${SLUG}.${QR}`, TOKEN);
    api(takeaway(), customerOrder({ status: 'served' }));
    renderCustomer(`${BASE}/order/o1`);
    expect(await screen.findByText('তৈরি, কাউন্টার থেকে নিন')).toBeInTheDocument();
    expect(screen.getByText('আপনার অর্ডার নম্বর').closest('section')).toHaveTextContent('কাউন্টারে নম্বর বলে টাকা দিন ও খাবার নিন');
  });

  test('paid: thanks, and the ticket stops asking for money', async () => {
    api(takeaway(), customerOrder({ status: 'paid' }));
    renderCustomer(`${BASE}/order/o1`);
    expect(await screen.findByText('টাকা পরিশোধ হয়েছে। ধন্যবাদ!')).toBeInTheDocument();
    expect(screen.queryByText(/টাকা সেখানেই দিতে হবে/)).not.toBeInTheDocument();
  });

  test('a cancelled takeaway order has no ticket', async () => {
    api(takeaway(), customerOrder({ status: 'cancelled' }));
    renderCustomer(`${BASE}/order/o1`);
    await screen.findByText('অর্ডার বাতিল হয়েছে', { selector: 'p' });
    expect(screen.queryByText('আপনার অর্ডার নম্বর')).not.toBeInTheDocument();
  });

  test('a dining table order page is unchanged: waiter words, bill button, live socket', async () => {
    api(dine(), customerOrder({ status: 'placed' }));
    renderCustomer(`${BASE}/order/o1`);
    expect(await screen.findByText('ওয়েটার যাচাই করছেন')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'বিল চাই' })).toBeInTheDocument();
    expect(screen.queryByText('আপনার অর্ডার নম্বর')).not.toBeInTheDocument();
    await vi.waitFor(() => expect(live.connected).toBe(true));
  });
});
