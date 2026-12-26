import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import AdminHome from '../src/features/admin/AdminHome.jsx';
import { renderScreen, mockApi } from './helpers/render.jsx';

const socket = vi.hoisted(() => ({ handlers: {} }));
vi.mock('../src/lib/socket.js', () => {
  const s = {
    on: (e, h) => (socket.handlers[e] ??= new Set()).add(h),
    off: (e, h) => socket.handlers[e]?.delete(h),
  };
  return { getSocket: () => s, connectSocket: () => s, disconnectSocket: () => {} };
});

vi.setConfig({ testTimeout: 20000 });

const SALES = { from: 'x', to: 'x', orders: 2, payments: 2, subtotal: 1000000, vat: 50000, serviceCharge: 100000, gross: 1250000, refunds: 0, refundCount: 0, net: 1250000, byDay: [] };

describe('dashboard figures', () => {
  test('a figure counts up to the real value, and a refetch with the same numbers leaves the text alone', async () => {
    let calls = 0;
    mockApi({
      'GET /orders': (url) => (url.searchParams.get('status') === 'placed' ? { items: [{ id: '1', status: 'placed' }], nextCursor: null } : { items: [{ id: '1', status: 'placed' }, { id: '2', status: 'paid' }], nextCursor: null }),
      'GET /reports/sales': () => {
        calls += 1;
        return SALES;
      },
      'GET /sessions': { items: [{ id: 's1' }] },
      'GET /refunds': { items: [], nextCursor: null },
    });
    renderScreen(<AdminHome />, { user: { role: 'owner' } });
    const revenue = (await screen.findAllByText('৳12,500'))[0]; // revenue and net are the same figure here
    expect(revenue).toBeInTheDocument();
    const before = calls;
    await act(async () => {
      socket.handlers['order:status']?.forEach((h) => h());
      await new Promise((r) => setTimeout(r, 700));
    });
    await waitFor(() => expect(calls).toBeGreaterThan(before)); // it did refetch
    // ... and the very same text node is still showing the same value (no flash back to zero)
    expect(screen.getAllByText('৳12,500')[0]).toBe(revenue);
    fireEvent.focus(document.body);
  });
});
