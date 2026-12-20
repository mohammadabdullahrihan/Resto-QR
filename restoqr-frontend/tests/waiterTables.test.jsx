import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { iso, line, makeSocket, order, tables } from './waiterFixtures.js';

const socket = vi.hoisted(() => ({ current: null }));
vi.mock('../src/lib/socket.js', () => ({ getSocket: () => socket.current, connectSocket: () => socket.current, disconnectSocket: () => {} }));

import TablesPage from '../src/features/waiter/TablesPage.jsx';

const user = { role: 'waiter' };
const open = () => renderScreen(<TablesPage />, { route: '/staff/waiter/tables', path: '/staff/waiter/tables', user });

const sessions = [
  { id: 's2', tableId: 't2', tableLabel: '6', status: 'open', openedAt: iso(600_000), orderCount: 2, runningTotal: 1000 },
  { id: 's3', tableId: 't3', tableLabel: 'ছাদ-১', status: 'billing', openedAt: iso(900_000), orderCount: 1, runningTotal: 500 },
];
const calls = [{ id: 'c1', tableId: 't1', tableLabel: '5', type: 'waiter', status: 'open', createdAt: iso(20_000) }];

beforeEach(() => {
  socket.current = makeSocket();
});

describe('W4 tables & calls', () => {
  test('colour-coded tiles that also say what they mean: free / has orders / calling / bill requested', async () => {
    mockApi({ 'GET /tables': { items: tables }, 'GET /sessions': { items: sessions }, 'GET /calls': { items: calls } });
    open();
    const t1 = (await screen.findByRole('button', { name: /^5/ })).textContent;
    expect(t1).toContain('ওয়েটার ডাকছে');
    expect(screen.getByRole('button', { name: /^6/ })).toHaveTextContent('অর্ডার চলছে');
    expect(screen.getByRole('button', { name: /^6/ })).toHaveTextContent('2টি অর্ডার');
    expect(screen.getByRole('button', { name: /^ছাদ-১/ })).toHaveTextContent('বিল চাইছে');
    // the open call is also listed with its acknowledge button
    expect(screen.getByText('ওয়েটার ডাকছেন')).toBeInTheDocument();
  });

  test('a bill call on a table without billing session still reads "bill requested"; a table without anything is free', async () => {
    mockApi({
      'GET /tables': { items: tables },
      'GET /sessions': { items: [] },
      'GET /calls': { items: [{ id: 'c9', tableId: 't2', tableLabel: '6', type: 'bill', status: 'open', createdAt: iso(1000) }] },
    });
    open();
    expect(await screen.findByRole('button', { name: /^6/ })).toHaveTextContent('বিল চাইছে');
    expect(screen.getByRole('button', { name: /^5/ })).toHaveTextContent('খালি');
  });

  test('sessions failed to load: tiles say "status unknown" (dashed), never "free"', async () => {
    mockApi({ 'GET /tables': { items: tables }, 'GET /sessions': apiError(500, 'INTERNAL'), 'GET /calls': { items: calls } });
    open();
    const t6 = await screen.findByRole('button', { name: /^6/ });
    expect(t6).toHaveTextContent('অবস্থা জানা যায়নি');
    expect(t6).toHaveClass('border-dashed');
    expect(t6).not.toHaveTextContent('খালি');
    expect(screen.getByRole('button', { name: /^5/ })).toHaveTextContent('ওয়েটার ডাকছে'); // a call is a fact even without sessions
    expect(screen.getByRole('button', { name: 'আবার চেষ্টা করুন' })).toBeInTheDocument();
  });

  test('while the sessions are still loading there are no tiles (a skeleton, not a wall of "free")', async () => {
    mockApi({ 'GET /tables': { items: tables }, 'GET /sessions': () => new Promise(() => {}), 'GET /calls': { items: [] } });
    open();
    await screen.findByRole('heading', { name: 'টেবিল' });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /^6/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /খালি/ })).not.toBeInTheDocument();
  });

  test('acknowledging a call removes it', async () => {
    let list = calls;
    const api = mockApi({
      'GET /tables': { items: tables },
      'GET /sessions': { items: [] },
      'GET /calls': () => ({ items: list }),
      'PATCH /calls/:id/handle': () => {
        list = [];
        return { call: { id: 'c1', status: 'handled' } };
      },
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'হ্যান্ডেল করেছি' }));
    await waitFor(() => expect(api.calls('PATCH /calls/:id/handle')[0].path).toBe('/calls/c1/handle'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'হ্যান্ডেল করেছি' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /^5/ })).toHaveTextContent('খালি');
  });

  test('tapping a table lists the orders of its session; a ready one can be served', async () => {
    let status = 'ready';
    const api = mockApi({
      'GET /tables': { items: tables },
      'GET /sessions': { items: sessions },
      'GET /calls': { items: [] },
      'GET /sessions/:id': () => ({
        session: { id: 's2', status: 'open' },
        bill: { orders: [{ ...order({ id: 'o1', orderNo: 3, status, items: [line()] }), billable: true }, { ...order({ id: 'o2', orderNo: 4, status: 'placed' }), billable: false }] },
      }),
      'PATCH /orders/:id/status': () => {
        status = 'served';
        return { order: order({ status: 'served' }) };
      },
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: /^6/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('link', { name: '#3' })).toHaveAttribute('href', '/staff/waiter/orders/o1');
    expect(within(dialog).getByText('যাচাইয়ের অপেক্ষায়')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'পরিবেশিত' }));
    await waitFor(() => expect(api.calls('PATCH /orders/:id/status')).toHaveLength(1));
    await waitFor(() => expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'পরিবেশিত' })).not.toBeInTheDocument());
  });

  test('a free table shows that it has no orders', async () => {
    mockApi({ 'GET /tables': { items: tables }, 'GET /sessions': { items: [] }, 'GET /calls': { items: [] } });
    open();
    fireEvent.click(await screen.findByRole('button', { name: /^5/ }));
    expect(await screen.findByText('এই টেবিলে এখন কোনো অর্ডার নেই')).toBeInTheDocument();
  });

  test('no tables: empty state', async () => {
    mockApi({ 'GET /tables': { items: [] }, 'GET /sessions': { items: [] }, 'GET /calls': { items: [] } });
    open();
    expect(await screen.findByText('টেবিল নেই — ম্যানেজারকে বলুন')).toBeInTheDocument();
  });

  test('a failed tables load shows Retry', async () => {
    let n = 0;
    mockApi({
      'GET /tables': () => (++n === 1 ? apiError(403, 'ROLE_FORBIDDEN') : { items: tables }),
      'GET /sessions': { items: [] },
      'GET /calls': { items: [] },
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'আবার চেষ্টা করুন' }));
    expect(await screen.findByRole('button', { name: /^5/ })).toBeInTheDocument();
  });
  test('the legend counts the tables in each state (icon, word and number)', async () => {
    mockApi({ 'GET /tables': { items: tables }, 'GET /sessions': { items: sessions }, 'GET /calls': { items: calls } });
    open();
    await screen.findByRole('button', { name: /^5/ });
    const legend = screen.getByRole('list', { name: 'টেবিলের অবস্থা' });
    const item = (word) => within(legend).getByText(word).closest('li');
    expect(item('ওয়েটার ডাকছে')).toHaveTextContent('1');
    expect(item('অর্ডার চলছে')).toHaveTextContent('1');
    expect(item('বিল চাইছে')).toHaveTextContent('1');
    expect(item('খালি')).toHaveTextContent('0');
  });
});

