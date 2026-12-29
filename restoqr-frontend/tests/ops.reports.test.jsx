import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from '../src/i18n/index.js';
import ReportsPage from '../src/features/admin/ops/ReportsPage.jsx';
import AuditPage from '../src/features/admin/ops/AuditPage.jsx';
import { addDays, dhakaDate } from '../src/lib/format.js';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { findPageAlert } from './opsPageAlert.js';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });
const t = i18n.t.bind(i18n);

const day = (date, o = {}) => ({ date, orders: 0, subtotal: 0, vat: 0, serviceCharge: 0, gross: 0, refunds: 0, refundCount: 0, net: 0, ...o });
const SALES = {
  from: '2026-12-13', to: '2026-12-14', orders: 7, payments: 6, subtotal: 800000, vat: 40000, serviceCharge: 80000, gross: 920000, refunds: 30000, refundCount: 1, net: 890000,
  byDay: [day('2026-12-13', { orders: 4, gross: 500000, net: 500000 }), day('2026-12-14', { orders: 3, gross: 420000, refunds: 30000, refundCount: 1, net: 390000 })],
};
const TOP = { items: [{ menuItemId: 'm1', name: 'বিরিয়ানি', qty: 12, revenue: 360000 }, { menuItemId: 'm2', name: 'লাচ্ছি', qty: 9, revenue: 90000 }] };

describe('Sales report (A6)', () => {
  test("shows the server's figures verbatim for today, plus the best sellers", async () => {
    const fetch = mockApi({ 'GET /reports/sales': { ...SALES, byDay: [SALES.byDay[0]] }, 'GET /reports/top-items': TOP });
    renderScreen(<ReportsPage />, { user: { role: 'manager' } });
    expect(await screen.findByText('৳9,200')).toBeInTheDocument(); // gross
    expect(screen.getByText('৳400')).toBeInTheDocument(); // vat
    expect(screen.getByText('৳800')).toBeInTheDocument(); // service
    expect(screen.getByText('৳300')).toBeInTheDocument(); // refunds
    expect(screen.getByText('৳8,900')).toBeInTheDocument(); // net
    expect(await screen.findByText('বিরিয়ানি')).toBeInTheDocument();
    expect(fetch.calls('GET /reports/sales')[0].query).toEqual({ from: dhakaDate(), to: dhakaDate() });
    expect(fetch.calls('GET /reports/top-items')[0].query.limit).toBe('10');
  });

  test('tips are a separate line under the figures, never part of gross or net; no tips, no line', async () => {
    mockApi({ 'GET /reports/sales': { ...SALES, byDay: [SALES.byDay[0]], tips: 35000, tipCount: 4 }, 'GET /reports/top-items': TOP });
    const { unmount } = renderScreen(<ReportsPage />, { user: { role: 'manager' } });
    const line = await screen.findByText(/টিপ: 4টি পেমেন্টে মোট/);
    expect(line).toHaveTextContent('৳350');
    expect(line).toHaveTextContent('বিক্রির হিসাবের বাইরে');
    expect(await screen.findByText('৳9,200')).toBeInTheDocument(); // gross untouched (the figures count up, so wait for them)
    unmount();

    mockApi({ 'GET /reports/sales': { ...SALES, byDay: [SALES.byDay[0]], tips: 0, tipCount: 0 }, 'GET /reports/top-items': TOP });
    renderScreen(<ReportsPage />, { user: { role: 'manager' } });
    await screen.findByText('৳9,200');
    expect(screen.queryByText(/টিপ:/)).not.toBeInTheDocument();
  });

  test('the 7-day preset asks for the last 7 Dhaka days and lists every day', async () => {
    const fetch = mockApi({ 'GET /reports/sales': SALES, 'GET /reports/top-items': TOP });
    renderScreen(<ReportsPage />, { user: { role: 'owner' } });
    await screen.findByText('৳9,200');
    fireEvent.click(screen.getByRole('tab', { name: t('ops.reports.range.days7') }));
    await waitFor(() => expect(fetch.calls('GET /reports/sales').at(-1).query).toEqual({ from: addDays(dhakaDate(), -6), to: dhakaDate() }));
    expect(await screen.findByRole('table', { name: t('ops.reports.byDay.title') })).toBeInTheDocument();
  });

  test('a negative day is shown with a minus sign, not as an error', async () => {
    mockApi({
      'GET /reports/sales': { ...SALES, net: -5000, gross: 0, refunds: 5000, refundCount: 1, orders: 0, byDay: [day('2026-12-13', { refunds: 5000, refundCount: 1, net: -5000 })] },
      'GET /reports/top-items': { items: [] },
    });
    renderScreen(<ReportsPage />, { user: { role: 'owner' } });
    expect(await screen.findByText('\u2212৳50')).toBeInTheDocument();
  });

  test('custom range: validates before asking, then sends both days', async () => {
    const fetch = mockApi({ 'GET /reports/sales': SALES, 'GET /reports/top-items': TOP });
    renderScreen(<ReportsPage />, { user: { role: 'owner' } });
    await screen.findByText('৳9,200');
    fireEvent.click(screen.getByRole('tab', { name: t('ops.reports.range.custom') }));
    expect(await screen.findByText(t('ops.reports.pickRange'))).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(t('ops.reports.from')), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText(t('ops.reports.to')), { target: { value: '2026-12-05' } });
    expect(await screen.findByText(t('ops.reports.problem.order'))).toBeInTheDocument();
    const asked = fetch.calls('GET /reports/sales').length;
    fireEvent.change(screen.getByLabelText(t('ops.reports.to')), { target: { value: '2026-12-12' } });
    await waitFor(() => expect(fetch.calls('GET /reports/sales').length).toBe(asked + 1));
    expect(fetch.calls('GET /reports/sales').at(-1).query).toEqual({ from: '2026-12-10', to: '2026-12-12' });
  });

  test('an empty range says so; an error offers Retry', async () => {
    let fail = true;
    mockApi({
      'GET /reports/sales': () => (fail ? apiError(500, 'INTERNAL') : { ...SALES, orders: 0, refundCount: 0, gross: 0, refunds: 0, net: 0, byDay: [day('2026-12-14')] }),
      'GET /reports/top-items': { items: [] },
    });
    renderScreen(<ReportsPage />, { user: { role: 'owner' } });
    expect(await findPageAlert()).toHaveTextContent(t('errors.INTERNAL'));
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByText(t('ops.reports.empty'))).toBeInTheDocument();
  });
});

const ROW = (id, o = {}) => ({ id, action: 'settings.update', entity: 'restaurant', entityId: 'e1', actorId: 'u1', actorName: 'মালিক', actorRole: 'owner', before: { vatPercent: 5 }, after: { vatPercent: 7.5 }, ip: '10.0.0.1', createdAt: '2026-12-14T06:30:00.000Z', ...o });

describe('Audit log (A7)', () => {
  const routes = (extra = {}) => ({
    'GET /audit': (url) => (url.searchParams.get('cursor') ? { items: [ROW('a3', { action: 'user.create', entity: 'user', before: null, after: { name: 'রহিম' } })], nextCursor: null } : { items: [ROW('a1'), ROW('a2', { action: 'refund.approve', entity: 'refund', before: null, after: { amount: 25000 } })], nextCursor: 'a2' }),
    'GET /users': { items: [{ id: 'u1', name: 'মালিক', role: 'owner' }], nextCursor: null },
    ...extra,
  });

  test('lists entries newest first with actor, action, entity and summary; Load more fetches the next page by cursor', async () => {
    const fetch = mockApi(routes());
    renderScreen(<AuditPage />, { user: { role: 'manager' } });
    expect(await screen.findByText(t('ops.audit.actions.refund.approve'), { selector: 'td span' })).toBeInTheDocument();
    expect(screen.getAllByText(/মালিক/).length).toBeGreaterThan(0);
    expect(screen.getByText('৳250')).toBeInTheDocument(); // money rows show the amount
    fireEvent.click(screen.getByRole('button', { name: t('common.moreItems') }));
    expect(await screen.findByText(t('ops.audit.actions.user.create'), { selector: 'td span' })).toBeInTheDocument();
    expect(fetch.calls('GET /audit').at(-1).query.cursor).toBe('a2');
    expect(screen.queryByRole('button', { name: t('common.moreItems') })).not.toBeInTheDocument();
  });

  test('filters are sent to the server and can be cleared', async () => {
    const fetch = mockApi(routes());
    renderScreen(<AuditPage />, { user: { role: 'owner' } });
    await screen.findAllByText(t('ops.audit.view'));
    fireEvent.change(screen.getByLabelText(t('ops.audit.filter.action')), { target: { value: 'refund.approve' } });
    fireEvent.change(screen.getByLabelText(t('ops.audit.filter.from')), { target: { value: '2026-12-01' } });
    await waitFor(() => expect(fetch.calls('GET /audit').at(-1).query).toMatchObject({ action: 'refund.approve', from: '2026-12-01' }));
    fireEvent.click(screen.getByRole('button', { name: t('ops.audit.filter.clear') }));
    await waitFor(() => expect(fetch.calls('GET /audit').at(-1).query.action).toBeUndefined());
  });

  test('a row opens a read-only before/after view', async () => {
    mockApi(routes());
    renderScreen(<AuditPage />, { user: { role: 'owner' } });
    const views = await screen.findAllByRole('button', { name: new RegExp(t('ops.audit.view')) });
    // each view button says which row it opens (action + time), so a screen-reader list of buttons is not 50 x "View"
    const names = views.map((b) => b.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(names.length);
    expect(names[1]).toContain(t('ops.audit.actions.refund.approve'));
    fireEvent.click(views[0]);
    const dialog = await screen.findByRole('dialog');
    // D82: plain words, never raw data: a labelled line per changed field, and no <pre> / JSON anywhere in the view.
    expect(within(dialog).getByText(t('ops.audit.whatChanged'))).toBeInTheDocument();
    expect(within(dialog).getByText(t('ops.audit.fields.vatPercent'))).toBeInTheDocument();
    expect(dialog.querySelector('pre')).toBeNull();
    expect(dialog.textContent).not.toMatch(/[{}"]/);
  });

  test('empty list and error with Retry', async () => {
    let fail = true;
    mockApi(routes({ 'GET /audit': () => (fail ? apiError(500, 'INTERNAL') : { items: [], nextCursor: null }) }));
    renderScreen(<AuditPage />, { user: { role: 'owner' } });
    expect(await findPageAlert()).toHaveTextContent(t('errors.INTERNAL'));
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByText(t('ops.audit.empty'))).toBeInTheDocument();
  });
});
