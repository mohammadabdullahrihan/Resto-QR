import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from '../src/i18n/index.js';
import AdminHome from '../src/features/admin/AdminHome.jsx';
import * as socketModule from '../src/lib/socket.js';
import { addDays, dhakaDate } from '../src/lib/format.js';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { findPageAlert } from './opsPageAlert.js';

// The socket itself is faked: tests push events through it.
vi.mock('../src/lib/socket.js', () => {
  const handlers = {};
  const socket = {
    on: (e, h) => (handlers[e] ??= new Set()).add(h),
    off: (e, h) => handlers[e]?.delete(h),
    emit: (e) => handlers[e]?.forEach((h) => h()),
  };
  return { getSocket: () => socket, connectSocket: () => socket, disconnectSocket: () => {}, __socket: socket };
});

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });

const t = i18n.t.bind(i18n);
const order = (id, status) => ({ id, status });
const TODAY = [order('1', 'placed'), order('2', 'placed'), order('3', 'confirmed'), order('4', 'paid'), order('5', 'paid'), order('6', 'cancelled')];
const SALES = { from: 'x', to: 'x', orders: 2, payments: 2, subtotal: 1000000, vat: 50000, serviceCharge: 100000, gross: 1250000, refunds: 50000, refundCount: 1, net: 1200000, byDay: [] };

function api(overrides = {}) {
  return mockApi({
    'GET /orders': (url) => (url.searchParams.get('status') === 'placed' ? { items: [order('1', 'placed'), order('2', 'placed')], nextCursor: null } : { items: TODAY, nextCursor: null }),
    'GET /reports/sales': SALES,
    'GET /sessions': { items: [{ id: 's1' }, { id: 's2' }, { id: 's3' }] },
    'GET /refunds': { items: [{ id: 'r1' }], nextCursor: null },
    ...overrides,
  });
}

const show = (role = 'manager') => renderScreen(<AdminHome />, { user: { role } });

describe('Admin dashboard (A0)', () => {
  test("shows today's numbers straight from the server, the status counts and the pending badges", async () => {
    const fetch = api();
    show();

    // Revenue and net are the report's own figures, never recomputed.
    expect(await screen.findByText('৳12,500')).toBeInTheDocument();
    expect(screen.getByText('৳12,000')).toBeInTheDocument();

    const stat = (label) => screen.getByText(label).closest('[data-testid="kpi"]');
    await waitFor(() => expect(within(stat(t('ops.dashboard.pendingConfirm'))).getByText('2')).toBeInTheDocument());
    expect(stat(t('ops.dashboard.pendingConfirm'))).toHaveAttribute('href', '/staff/waiter');
    expect(within(stat(t('ops.dashboard.pendingRefunds'))).getByText('1')).toBeInTheDocument();
    expect(stat(t('ops.dashboard.pendingRefunds'))).toHaveAttribute('href', '/admin/refunds');
    expect(within(stat(t('ops.dashboard.openTables'))).getByText('3')).toBeInTheDocument();
    expect(within(stat(t('ops.dashboard.orders'))).getByText('6')).toBeInTheDocument();

    // Status counts: 2 placed, 2 paid, one each of confirmed and cancelled.
    const row = (status) => screen.getByText(t(`status.${status}`)).closest('li');
    expect(within(row('placed')).getByText('2')).toBeInTheDocument();
    expect(within(row('paid')).getByText('2')).toBeInTheDocument();
    expect(within(row('rejected')).getByText('0')).toBeInTheDocument();

    // The report is asked for today in Dhaka, both bounds.
    const sales = fetch.calls('GET /reports/sales')[0].query;
    expect(sales).toEqual({ from: dhakaDate(), to: dhakaDate() });
  });

  test('shows a skeleton while loading and an empty line when nothing was ordered today', async () => {
    api({ 'GET /orders': { items: [], nextCursor: null }, 'GET /reports/sales': { ...SALES, orders: 0, gross: 0, net: 0, refunds: 0, refundCount: 0 } });
    show();
    expect(document.querySelector('[aria-hidden="true"].animate-shimmer')).toBeInTheDocument();
    expect(await screen.findByText(t('ops.dashboard.noOrdersToday'))).toBeInTheDocument();
  });

  test('a failed number shows an error banner with Retry and the rest still render; Retry refetches', async () => {
    let fail = true;
    const fetch = api({ 'GET /reports/sales': () => (fail ? apiError(500, 'INTERNAL') : SALES) });
    show();
    expect(await findPageAlert()).toHaveTextContent(t('errors.INTERNAL'));
    expect(await screen.findByText(t('ops.dashboard.byStatus'))).toBeInTheDocument();
    expect(screen.queryByText('৳12,500')).not.toBeInTheDocument();
    // a failed stat is a visible dash with spoken text, never an empty or silent cell
    expect(screen.getAllByText(t('ops.dashboard.unavailable'))[0]).toHaveClass('sr-only');
    expect(screen.getAllByText('\u2014').length).toBeGreaterThan(0);

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByText('৳12,500')).toBeInTheDocument();
    expect(fetch.calls('GET /reports/sales').length).toBeGreaterThan(1);
  });

  test('refreshes on a live order event', async () => {
    const fetch = api();
    show();
    await screen.findByText('৳12,500');
    const before = fetch.calls('GET /reports/sales').length;
    act(() => socketModule.__socket.emit('order:new'));
    await waitFor(() => expect(fetch.calls('GET /reports/sales').length).toBe(before + 2)); // today's numbers and the 7-day chart
  });

  test('quick links include staff and settings for an owner only', async () => {
    api();
    const { unmount } = show('manager');
    await screen.findByText('৳12,500');
    expect(screen.queryByRole('link', { name: new RegExp(t('adminNav.staff')) })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: new RegExp(t('adminNav.reports')) })).toHaveAttribute('href', '/admin/reports');
    unmount();

    api();
    show('owner');
    expect(await screen.findByRole('link', { name: new RegExp(t('adminNav.staff')) })).toHaveAttribute('href', '/admin/staff');
    expect(screen.getByRole('link', { name: new RegExp(t('adminNav.settings')) })).toBeInTheDocument();
  });

  describe('last 7 days chart', () => {
    const days = (grosses) => grosses.map((gross, i) => ({ date: addDays(dhakaDate(), i - 6), orders: gross ? 2 : 0, gross, refunds: 0, net: gross }));

    test('asks the reports endpoint for the last 7 Dhaka days and draws one bar per day with a text summary', async () => {
      const fetch = api({
        'GET /reports/sales': (url) => (url.searchParams.get('from') === url.searchParams.get('to') ? SALES : { ...SALES, byDay: days([100000, 0, 250000, 50000, 0, 120000, 80000]) }),
      });
      const { container } = show();
      expect(await screen.findByText(t('ops.dashboard.chart.title'))).toBeInTheDocument();
      await waitFor(() => expect(container.querySelectorAll('[data-testid="sales-chart"] rect')).toHaveLength(7));
      const range = fetch.calls('GET /reports/sales').map((c) => c.query).find((q) => q.from !== q.to);
      expect(range).toEqual({ from: addDays(dhakaDate(), -6), to: dhakaDate() });
      // the picture is decorative; the same numbers are written out for screen readers (total ৳ 6,000, best day ৳ 2,500)
      expect(container.querySelector('[data-testid="sales-chart"]')).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByText(/৳6,000/, { selector: 'p.sr-only' })).toHaveTextContent('৳2,500');
      expect(screen.getAllByRole('listitem').filter((li) => li.closest('ul.sr-only'))).toHaveLength(7);
    });

    test("yesterday's summary comes from the same weekly report, with a pace pill against it", async () => {
      const fetch = api({
        'GET /reports/sales': (url) =>
          url.searchParams.get('from') === url.searchParams.get('to') ? { ...SALES, gross: 60000, net: 60000 } : { ...SALES, byDay: days([100000, 0, 250000, 50000, 0, 120000, 80000]) },
      });
      show();
      const title = await screen.findByText(t('ops.dashboard.yesterday.title'));
      const card = title.closest('div').parentElement.parentElement; // title block -> header row -> card body
      expect(within(card).getByText(addDays(dhakaDate(), -1).slice(0, 4), { exact: false })).toBeInTheDocument(); // the day it speaks about, named
      const cells = card.querySelectorAll('dd');
      expect([...cells].map((c) => c.textContent.replace(/\s/g, ''))).toEqual(['2', '৳1,200', '৳1,200']); // orders, sales and net of yesterday: the report's own figures
      expect(within(card).getByText(t('ops.dashboard.yesterday.pace', { pct: 50 }))).toBeInTheDocument(); // ৳600 so far of ৳1,200
      // no extra request: it reads the seven-day report the chart already asked for
      expect(fetch.calls('GET /reports/sales').filter((c) => c.query.from !== c.query.to)).toHaveLength(1);
    });

    test('a quiet yesterday says so in one line and shows no pace pill', async () => {
      api({
        'GET /reports/sales': (url) => (url.searchParams.get('from') === url.searchParams.get('to') ? SALES : { ...SALES, byDay: days([100000, 0, 250000, 50000, 0, 0, 80000]) }),
      });
      show();
      expect(await screen.findByText(t('ops.dashboard.yesterday.none'))).toBeInTheDocument();
      expect(screen.queryByText(/গতকালের \d+%/)).not.toBeInTheDocument();
    });

    test('a week without sales shows an empty state instead of flat bars', async () => {
      api({ 'GET /reports/sales': { ...SALES, byDay: days([0, 0, 0, 0, 0, 0, 0]), orders: 0, gross: 0 } });
      const { container } = show();
      expect(await screen.findByText(t('ops.dashboard.chart.empty'))).toBeInTheDocument();
      // the frame stays: the zero line is drawn and there are no bars
      expect(container.querySelector('[data-testid="sales-chart"]')).toBeNull();
      expect(container.querySelector('[data-testid="sales-chart-empty"]')).toBeInTheDocument();
      expect(container.querySelectorAll('[data-testid="sales-chart-empty"] rect')).toHaveLength(0);
    });
  });
});
