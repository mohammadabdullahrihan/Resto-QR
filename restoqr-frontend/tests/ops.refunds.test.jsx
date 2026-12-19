import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from '../src/i18n/index.js';
import RefundsPage from '../src/features/admin/ops/RefundsPage.jsx';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';
import { findPageAlert } from './opsPageAlert.js';

// Dialogs, keypads and several requests make these screens slow on a busy machine: give async waits room.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });

const t = i18n.t.bind(i18n);
const REQUESTED = { id: 'r1', paymentId: 'p1', orderId: 'o1', amount: 25000, reasonCode: 'wrong_item', note: 'ভুল পদ এসেছে', status: 'requested', requestedBy: 'c1', requestedAt: new Date(Date.now() - 5 * 60_000).toISOString(), decidedBy: null, decidedVia: null, decidedAt: null, decisionNote: null };
const APPROVED = { ...REQUESTED, id: 'r2', status: 'approved', orderId: 'o2', decidedBy: 'm1', decidedAt: new Date().toISOString(), decisionNote: 'ঠিক আছে' };
const APPROVERS = { items: [{ id: 'm1', name: 'রহিম', role: 'manager' }, { id: 'u1', name: 'মালিক', role: 'owner' }] };
const USERS = { items: [{ id: 'c1', name: 'সুমি', role: 'cashier' }, { id: 'm1', name: 'রহিম', role: 'manager' }], nextCursor: null };

function api(overrides = {}) {
  return mockApi({
    'GET /refunds': (url) => ({ items: { requested: [REQUESTED], approved: [APPROVED], denied: [] }[url.searchParams.get('status')] ?? [], nextCursor: null }),
    'GET /refunds/approvers': APPROVERS,
    'GET /users': USERS,
    // api.js refreshes once on any 401 (a wrong approver PIN is one too), so the refresh endpoint must answer.
    'POST /auth/refresh': { accessToken: 'fresh', user: { id: 'u1', name: 'Test', role: 'owner' } },
    'GET /orders/:id': (url) => ({ order: { id: 'o', orderNo: url.pathname.endsWith('o2') ? 8 : 12 } }),
    ...overrides,
  });
}
const show = () => renderScreen(<RefundsPage />, { user: { role: 'owner' } });
const press = (...d) => d.forEach((x) => fireEvent.click(screen.getByRole('button', { name: x })));
const openApprove = async () => {
  fireEvent.click(await screen.findByRole('button', { name: t('ops.refunds.approve') }));
  await screen.findByRole('combobox'); // the approver picker
};

describe('Refund approvals (A5)', () => {
  test('lists pending requests with order number, amount, reason, requester and age', async () => {
    api();
    show();
    expect(await screen.findByText(t('ops.refunds.order', { no: 12 }))).toBeInTheDocument();
    expect(screen.getByText('৳250')).toBeInTheDocument();
    expect(screen.getByText(t('ops.refunds.reasons.wrong_item'))).toBeInTheDocument();
    expect(screen.getByText('ভুল পদ এসেছে')).toBeInTheDocument();
    expect(await screen.findByText(new RegExp(t('ops.refunds.requestedBy', { name: 'সুমি' })))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(t('ops.age.minutes', { count: 5 })))).toBeInTheDocument();
    expect(screen.getByText(t('ops.refunds.state.requested'))).toBeInTheDocument();
  });

  test('approves with the approver and PIN from the modal (self preselected), then confirms with a toast', async () => {
    const fetch = api({ 'PATCH /refunds/:id/approve': { refund: { ...REQUESTED, status: 'approved' } } });
    show();
    await openApprove();
    expect(screen.getByRole('combobox')).toHaveValue('u1'); // the signed-in owner is preselected
    press('1', '2', '3', '4');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t('ops.refunds.approve') }));

    await waitFor(() => expect(fetch.calls('PATCH /refunds/:id/approve')).toHaveLength(1));
    expect(fetch.calls('PATCH /refunds/:id/approve')[0].body).toEqual({ approverId: 'u1', pin: '1234' });
    expect(fetch.calls('PATCH /refunds/:id/approve')[0].path).toBe('/refunds/r1/approve');
    expect(await screen.findByText(t('ops.refunds.approvedToast'))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test.each([
    ['SELF_APPROVAL', 403],
    ['PIN_LOCKED', 429],
    ['INVALID_CREDENTIALS', 401],
  ])('%s is shown in the modal and the dialog stays open', async (code, status) => {
    api({ 'PATCH /refunds/:id/approve': apiError(status, code) });
    show();
    await openApprove();
    press('1', '2', '3', '4');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t('ops.refunds.approve') }));
    expect(await within(screen.getByRole('dialog')).findByText(t(`errors.${code}`))).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  test('a refund someone else already decided closes the dialog with a toast', async () => {
    api({ 'PATCH /refunds/:id/approve': apiError(409, 'REFUND_STATE_INVALID') });
    show();
    await openApprove();
    press('1', '2', '3', '4');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t('ops.refunds.approve') }));
    expect(await screen.findByText(t('errors.REFUND_STATE_INVALID'))).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('denying needs a note and sends it with the PIN', async () => {
    const fetch = api({ 'PATCH /refunds/:id/deny': { refund: { ...REQUESTED, status: 'denied' } } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: t('ops.refunds.deny') }));
    await screen.findByRole('combobox');
    press('4', '4', '4', '4');
    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: t('ops.refunds.deny') });
    expect(confirm).toBeDisabled(); // the reason is required
    fireEvent.change(screen.getByLabelText(t('approver.noteRequired')), { target: { value: 'দাবি সঠিক নয়' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(fetch.calls('PATCH /refunds/:id/deny')).toHaveLength(1));
    expect(fetch.calls('PATCH /refunds/:id/deny')[0].body).toEqual({ approverId: 'u1', pin: '4444', note: 'দাবি সঠিক নয়' });
    expect(await screen.findByText(t('ops.refunds.deniedToast'))).toBeInTheDocument();
  });

  test('the history tabs show who decided and when', async () => {
    api();
    show();
    fireEvent.click(await screen.findByRole('tab', { name: new RegExp(t('ops.refunds.tab.approved')) }));
    expect(await screen.findByText(t('ops.refunds.order', { no: 8 }))).toBeInTheDocument();
    expect(await screen.findByText(new RegExp(t('ops.refunds.decidedBy', { name: 'রহিম' })))).toBeInTheDocument();
    expect(screen.getAllByText(t('ops.refunds.state.approved'))).toHaveLength(2); // tab + chip
    expect(screen.queryByRole('button', { name: t('ops.refunds.approve') })).not.toBeInTheDocument();
  });

  test('empty list, and an error with Retry', async () => {
    let fail = true;
    api({ 'GET /refunds': () => (fail ? apiError(500, 'INTERNAL') : { items: [], nextCursor: null }) });
    show();
    expect(await findPageAlert()).toHaveTextContent(t('errors.INTERNAL'));
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    expect(await screen.findByText(t('ops.refunds.empty.requested'))).toBeInTheDocument();
  });

  test('approve and deny are disabled while offline', async () => {
    api();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show();
    expect(await screen.findByRole('button', { name: t('ops.refunds.approve') })).toBeDisabled();
    expect(screen.getByRole('button', { name: t('ops.refunds.deny') })).toBeDisabled();
    expect(screen.getByText(t('offline.needsInternet'))).toBeInTheDocument();
    online.mockRestore();
  });
});
