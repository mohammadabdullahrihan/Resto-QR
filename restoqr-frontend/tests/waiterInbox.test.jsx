import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';

import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { iso, makeSocket, order, tables } from './waiterFixtures.js';

const socket = vi.hoisted(() => ({ current: null }));
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket.current, connectSocket: () => socket.current, disconnectSocket: () => {} }));

import Inbox from '../src/features/waiter/Inbox.jsx';

const user = { role: 'waiter' };
const open = () => renderScreen(<Inbox />, { path: '/staff/waiter', route: '/staff/waiter', user });

beforeEach(() => {
  socket.current = makeSocket();
});

describe('W1 inbox', () => {
  test('lists placed orders with table label, count, total and age colour (text + icon + colour)', async () => {
    mockApi({
      'GET /tables': { items: tables },
      'GET /calls': { items: [] },
      'GET /orders': {
        items: [
          order({ id: 'late', orderNo: 1, tableId: 't1', placedAt: iso(6 * 60_000) }),
          order({ id: 'warn', orderNo: 2, tableId: 't2', placedAt: iso(3 * 60_000) }),
          order({ id: 'ok', orderNo: 3, tableId: 't3', placedAt: iso(10_000) }),
        ],
      },
    });
    const { container } = open();
    expect(await screen.findByText('টেবিল ছাদ-১')).toBeInTheDocument();
    expect(screen.getByText('টেবিল 5')).toBeInTheDocument();
    expect(screen.getAllByText('2টি আইটেম')).toHaveLength(3);
    expect(screen.getAllByText('৳575')).toHaveLength(3);
    const levels = [...container.querySelectorAll('[data-level]')].map((n) => n.dataset.level);
    expect(levels).toEqual(['late', 'warn', 'ok']);
    expect(screen.getByText('অনেক দেরি')).toBeInTheDocument();
    expect(screen.getByText('অপেক্ষা বাড়ছে')).toBeInTheDocument();
    // the tab badge counts the waiting orders
    expect(within(screen.getByRole('tab', { name: /নতুন/ })).getByText('3')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /নতুন অর্ডার/ })).toHaveAttribute('href', '/staff/waiter/new');
  });

  test('empty state', async () => {
    mockApi({ 'GET /tables': { items: tables }, 'GET /calls': { items: [] }, 'GET /orders': { items: [] } });
    open();
    expect(await screen.findByText('কোনো নতুন অর্ডার নেই')).toBeInTheDocument();
  });

  test('a failed load shows a mapped error with Retry, never the code', async () => {
    let calls = 0;
    mockApi({
      'GET /tables': { items: tables },
      'GET /calls': { items: [] },
      'GET /orders': () => (++calls === 1 ? apiError(500, 'INTERNAL') : { items: [order()] }),
    });
    open();
    expect(await screen.findByText(/কিছু একটা ভুল হয়েছে/)).toBeInTheDocument();
    expect(screen.queryByText('INTERNAL')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByText('টেবিল 5')).toBeInTheDocument();
  });

  test('an order:new event highlights the new card after the list refreshes', async () => {
    let rows = [];
    mockApi({ 'GET /tables': { items: tables }, 'GET /calls': { items: [] }, 'GET /orders': () => ({ items: rows }) });
    const { client } = open();
    await screen.findByText('কোনো নতুন অর্ডার নেই');
    rows = [order({ id: 'n1', tableId: 't2' })];
    act(() => socket.current.trigger('order:new', { id: 'n1' }));
    await act(() => client.invalidateQueries({ queryKey: ['orders'] }));
    const card = (await screen.findByText('টেবিল 6')).closest('div.animate-new-order');
    expect(card).not.toBeNull();
    // the highlight is also plain text with an icon, not only an animation
    expect(within(card).getByTestId('fresh-chip')).toHaveTextContent('নতুন');
  });

  test('no connection and nothing cached: a "no internet" banner, not an empty inbox and not a skeleton', async () => {
    mockApi({ 'GET /tables': { items: tables }, 'GET /calls': { items: [] }, 'GET /orders': () => { throw new Error('offline'); } });
    open();
    expect(await screen.findByText(/ইন্টারনেট সংযোগ নেই/)).toBeInTheDocument();
    expect(screen.queryByText('কোনো নতুন অর্ডার নেই')).not.toBeInTheDocument();
  });

  test('"ongoing" shows statuses and lets a waiter mark a ready order served', async () => {
    let rows = [order({ id: 'r1', status: 'ready', tableId: 't2' }), order({ id: 'p1', orderNo: 8, status: 'preparing' })];
    const api = mockApi({
      'GET /tables': { items: tables },
      'GET /calls': { items: [] },
      'GET /orders': (url) => ({ items: url.searchParams.get('status') === 'placed' ? [] : rows }),
      'PATCH /orders/:id/status': () => {
        rows = rows.filter((o) => o.id !== 'r1');
        return { order: order({ id: 'r1', status: 'served' }) };
      },
    });
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /চলমান/ }));
    expect(await screen.findByText('প্রস্তুত')).toBeInTheDocument(); // status chip: label, not only colour
    expect(screen.getByText('রান্নায়')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'পরিবেশিত' }));
    await waitFor(() => expect(api.calls('PATCH /orders/:id/status')[0].body).toEqual({ status: 'served' }));
    expect(api.calls('PATCH /orders/:id/status')[0].path).toBe('/orders/r1/status');
    await waitFor(() => expect(screen.queryByText('প্রস্তুত')).not.toBeInTheDocument());
  });

  test('a 409 when serving is explained and the list refreshes', async () => {
    const api = mockApi({
      'GET /tables': { items: tables },
      'GET /calls': { items: [] },
      'GET /orders': (url) => ({ items: url.searchParams.get('status') === 'placed' ? [] : [order({ id: 'r1', status: 'ready' })] }),
      'PATCH /orders/:id/status': apiError(409, 'ORDER_STATE_INVALID'),
    });
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /চলমান/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'পরিবেশিত' }));
    expect(await screen.findByText('অর্ডারের অবস্থা বদলে গেছে')).toBeInTheDocument();
    await waitFor(() => expect(api.calls('GET /orders').length).toBeGreaterThan(2)); // refetched
    expect(screen.getByRole('button', { name: 'পরিবেশিত' })).toBeInTheDocument(); // rolled back
  });

  test('calls tab: acknowledge a call', async () => {
    let calls = [
      { id: 'c1', tableId: 't1', tableLabel: '5', type: 'waiter', status: 'open', createdAt: iso(30_000) },
      { id: 'c2', tableId: 't2', tableLabel: '6', type: 'bill', status: 'open', createdAt: iso(10_000) },
    ];
    const api = mockApi({
      'GET /tables': { items: tables },
      'GET /orders': { items: [] },
      'GET /calls': () => ({ items: calls }),
      'PATCH /calls/:id/handle': () => {
        calls = calls.filter((c) => c.id !== 'c1');
        return { call: { id: 'c1', status: 'handled' } };
      },
    });
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /কল/ }));
    expect(await screen.findByText('ওয়েটার ডাকছেন')).toBeInTheDocument();
    expect(screen.getByText('বিল চাইছেন')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'হ্যান্ডেল করেছি' })[0]);
    await waitFor(() => expect(api.calls('PATCH /calls/:id/handle')[0].path).toBe('/calls/c1/handle'));
    await waitFor(() => expect(screen.queryByText('ওয়েটার ডাকছেন')).not.toBeInTheDocument());
    expect(screen.getByText('বিল চাইছেন')).toBeInTheDocument();
  });

  test('calls tab empty state', async () => {
    mockApi({ 'GET /tables': { items: tables }, 'GET /orders': { items: [] }, 'GET /calls': { items: [] } });
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /কল/ }));
    expect(await screen.findByText('কোনো কল নেই')).toBeInTheDocument();
  });
});
